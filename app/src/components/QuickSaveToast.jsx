import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import AuthModal from './AuthModal';
import { saveArticle, removeSavedArticle, restoreSavedArticle } from '../services/firestoreService';

function postToParent(payload) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(payload, '*');
  }
}

function sendBackgroundMessage(payload) {
  const chromeApi = globalThis.chrome;
  if (chromeApi?.runtime?.sendMessage) {
    chromeApi.runtime.sendMessage(payload, () => {
      // Read lastError to avoid unchecked runtime.lastError warnings.
      void chromeApi.runtime.lastError;
    });
  }
}

export default function QuickSaveToast() {
  const { currentUser, loading: authLoading } = useAuth();
  const [article, setArticle] = useState(null);
  // 'saving' | 'saved' | 'undoing' | 'undone' | 'error'
  const [saveState, setSaveState] = useState('saving');
  const [alreadyExisted, setAlreadyExisted] = useState(false);
  const [previousArticle, setPreviousArticle] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  const savedKeyRef = useRef(null);
  const undoInProgressRef = useRef(false);
  const dismissTimerRef = useRef(null);
  const hoveredRef = useRef(false);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const closeToast = useCallback((clearBadge = true) => {
    clearDismissTimer();
    if (clearBadge) {
      sendBackgroundMessage({ action: 'clearBadge' });
    }
    postToParent({ type: 'CLOSE_NOTUBE_POPUP' });
  }, [clearDismissTimer]);

  const scheduleDismiss = useCallback((delayMs = 4500) => {
    clearDismissTimer();
    if (hoveredRef.current || undoInProgressRef.current) return;
    dismissTimerRef.current = setTimeout(() => {
      closeToast(true);
    }, delayMs);
  }, [clearDismissTimer, closeToast]);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.data?.type === 'NOTUBE_ARTICLE_PAYLOAD' && event.data.article) {
        setArticle(event.data.article);
      }
    };
    window.addEventListener('message', onMessage);
    postToParent({ type: 'NOTUBE_READY' });

    return () => {
      window.removeEventListener('message', onMessage);
      clearDismissTimer();
    };
  }, [clearDismissTimer]);

  const needsAuth = Boolean(article && !authLoading && !currentUser);
  const status = !article || authLoading
    ? 'waiting'
    : needsAuth
      ? 'auth'
      : saveState;

  useEffect(() => {
    if (!article || authLoading) return;

    if (!currentUser) {
      postToParent({ type: 'RESIZE_NOTUBE_POPUP', width: 400, height: 540 });
      return;
    }

    const saveKey = `${currentUser.uid}:${article.url}:${retryToken}`;
    if (savedKeyRef.current === saveKey) return;
    savedKeyRef.current = saveKey;

    let cancelled = false;
    postToParent({ type: 'RESIZE_NOTUBE_POPUP', width: 360, height: 96 });

    (async () => {
      try {
        const result = await saveArticle(currentUser.uid, article);
        if (cancelled) return;
        setAlreadyExisted(result.alreadyExisted);
        setPreviousArticle(result.previous);
        setErrorMessage('');
        setSaveState('saved');
        sendBackgroundMessage({ action: 'setBadge', text: '✓', color: '#10B981' });
        scheduleDismiss(4500);
      } catch (err) {
        if (cancelled) return;
        console.error('Quick save failed:', err);
        setErrorMessage(err?.message || 'Could not save article.');
        setSaveState('error');
        postToParent({ type: 'RESIZE_NOTUBE_POPUP', width: 360, height: 116 });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [article, authLoading, currentUser, retryToken, scheduleDismiss]);

  const handleUndo = async (openSavedSites = false) => {
    if (!currentUser || !article || undoInProgressRef.current) return;
    undoInProgressRef.current = true;
    clearDismissTimer();
    setErrorMessage('');
    setSaveState('undoing');
    try {
      if (previousArticle) {
        await restoreSavedArticle(currentUser.uid, previousArticle);
      } else {
        await removeSavedArticle(currentUser.uid, article.url);
      }
      sendBackgroundMessage({ action: 'clearBadge' });
      if (openSavedSites) {
        // Wait for the rollback before replacing the toast, which unmounts its controls.
        postToParent({ type: 'OPEN_NOTUBE_SAVED_SITES' });
        return;
      }
      setSaveState('undone');
      dismissTimerRef.current = setTimeout(() => {
        closeToast(false);
      }, 1500);
    } catch (err) {
      console.error('Undo failed:', err);
      setErrorMessage('Could not undo save. Try again.');
      setSaveState('saved');
    } finally {
      undoInProgressRef.current = false;
    }
  };

  const handleRetry = () => {
    setSaveState('saving');
    setErrorMessage('');
    setRetryToken((n) => n + 1);
  };

  if (status === 'auth') {
    return (
      <div className="w-screen h-screen bg-slate-900 text-slate-50 relative overflow-hidden">
        <div className="px-4 pt-3 pb-1 text-center">
          <p className="text-xs font-medium text-indigo-300">
            Sign in to save articles to your devices
          </p>
        </div>
        <AuthModal
          isOpen={true}
          onClose={() => closeToast(true)}
          onSuccess={() => {}}
        />
      </div>
    );
  }

  const canAutoDismiss = status === 'saved' && !errorMessage;
  const isUndoing = status === 'undoing';

  return (
    <div
      className="w-screen h-screen bg-slate-900 text-slate-50 border border-white/10 rounded-[14px] px-4 py-3 flex items-center justify-between gap-3 select-none"
      onFocus={clearDismissTimer}
      onBlur={(event) => {
        if (canAutoDismiss && !event.currentTarget.contains(event.relatedTarget)) {
          scheduleDismiss(2500);
        }
      }}
      onMouseEnter={() => {
        hoveredRef.current = true;
        if (status === 'saved') clearDismissTimer();
      }}
      onMouseLeave={(event) => {
        hoveredRef.current = false;
        if (canAutoDismiss && !event.currentTarget.contains(document.activeElement)) {
          scheduleDismiss(2500);
        }
      }}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {status === 'waiting' || status === 'saving' || isUndoing ? (
          <svg className="w-5 h-5 text-indigo-400 animate-spin shrink-0" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
        ) : status === 'saved' ? (
          <div className="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
            </svg>
          </div>
        ) : status === 'undone' ? (
          <div className="w-7 h-7 rounded-full bg-slate-700 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
            </svg>
          </div>
        ) : (
          <div className="w-7 h-7 rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-100 leading-tight">
            {isUndoing
              ? 'Undoing article save…'
              : status === 'waiting' || status === 'saving'
                ? 'Saving article…'
                : status === 'saved'
                  ? (alreadyExisted ? 'Moved to top of saved' : 'Saved to your devices')
                  : status === 'undone'
                    ? (previousArticle ? 'Restored previous state' : 'Removed')
                    : 'Save failed'}
          </p>
          <p className="text-xs text-slate-400 truncate mt-0.5">
            {errorMessage || article?.title}
          </p>
          {status === 'saved' && (
            <button
              type="button"
              onClick={() => handleUndo(true)}
              className="mt-1 text-xs font-medium text-indigo-300 hover:text-indigo-200 hover:underline"
            >
              Open Saved Sites
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {status === 'saved' && (
          <button
            type="button"
            onClick={() => handleUndo()}
            className="px-2.5 py-1 text-xs font-medium text-indigo-300 hover:text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 rounded-lg border border-indigo-500/30 transition-colors"
          >
            Undo
          </button>
        )}
        {status === 'error' && (
          <button
            type="button"
            onClick={handleRetry}
            className="px-2.5 py-1 text-xs font-medium text-indigo-300 hover:text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 rounded-lg border border-indigo-500/30 transition-colors"
          >
            Retry
          </button>
        )}
        <button
          type="button"
          onClick={() => closeToast(true)}
          disabled={isUndoing}
          aria-label="Dismiss"
          className="p-1 text-slate-400 hover:text-white rounded-md transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
