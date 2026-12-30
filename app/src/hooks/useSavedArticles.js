import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  removeSavedArticle,
  restoreSavedArticle,
  setSavedArticleRead,
  subscribeToSavedArticles,
} from '../services/firestoreService';
import { parseSavedArticles } from '../utils/savedArticles';

const getCacheKey = (uid) => `savedArticlesCache_${uid}`;

const readCachedArticles = (uid) =>
  new Promise((resolve) => {
    const storage = globalThis.chrome?.storage?.local;
    if (!storage) {
      resolve(null);
      return;
    }
    const key = getCacheKey(uid);
    storage.get([key], (result) => {
      if (globalThis.chrome?.runtime?.lastError) {
        resolve(null);
        return;
      }
      const raw = result?.[key];
      resolve(Array.isArray(raw) ? parseSavedArticles(raw) : null);
    });
  });

const writeCachedArticles = (uid, items) => {
  const storage = globalThis.chrome?.storage?.local;
  if (!storage || !uid) return;
  storage.set({ [getCacheKey(uid)]: items }, () => {
    void globalThis.chrome?.runtime?.lastError;
  });
};

const EMPTY_STATE = {
  uid: null,
  key: null,
  articles: [],
  loading: false,
  loadError: null,
  isOfflineCache: false,
  actionError: null,
  lastRemoved: null,
};

export function useSavedArticles(currentUser) {
  const uid = currentUser?.uid || null;
  const [reloadToken, setReloadToken] = useState(0);
  const sessionKey = uid ? `${uid}:${reloadToken}` : null;
  const [state, setState] = useState(EMPTY_STATE);

  const articlesRef = useRef([]);
  const activeUidRef = useRef(uid);
  const sessionKeyRef = useRef(sessionKey);
  const undoTimerRef = useRef(null);

  useEffect(() => {
    sessionKeyRef.current = sessionKey;
  }, [sessionKey]);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearUndoTimer(), [clearUndoTimer]);

  const isSameUser = Boolean(uid) && state.uid === uid;
  const isCurrentSession = Boolean(uid) && state.key === sessionKey;
  const articles = useMemo(
    () => (isSameUser ? state.articles : []),
    [isSameUser, state.articles]
  );
  const loading = Boolean(uid) && (isCurrentSession ? state.loading : articles.length === 0);
  const loadError = isCurrentSession ? state.loadError : null;
  const isOfflineCache = isCurrentSession ? state.isOfflineCache : false;
  const actionError = isCurrentSession ? state.actionError : null;
  const lastRemoved = isSameUser ? state.lastRemoved : null;

  useEffect(() => {
    articlesRef.current = articles;
  }, [articles]);

  useEffect(() => {
    const userChanged = activeUidRef.current !== uid;
    activeUidRef.current = uid;
    if (userChanged) {
      clearUndoTimer();
      articlesRef.current = [];
    }

    if (!uid || !sessionKey) {
      return undefined;
    }

    let cancelled = false;
    let snapshotDelivered = false;

    readCachedArticles(uid).then((cached) => {
      if (cancelled || snapshotDelivered) return;
      if (cached && cached.length > 0) {
        articlesRef.current = cached;
        setState({
          uid,
          key: sessionKey,
          articles: cached,
          loading: false,
          loadError: null,
          isOfflineCache: false,
          actionError: null,
          lastRemoved: null,
        });
      }
    });

    const unsubscribe = subscribeToSavedArticles(
      uid,
      (items) => {
        if (cancelled) return;
        snapshotDelivered = true;
        articlesRef.current = items;
        writeCachedArticles(uid, items);
        setState((prev) => ({
          uid,
          key: sessionKey,
          articles: items,
          loading: false,
          loadError: null,
          isOfflineCache: false,
          actionError: prev.uid === uid ? prev.actionError : null,
          lastRemoved: prev.uid === uid ? prev.lastRemoved : null,
        }));
      },
      () => {
        if (cancelled) return;
        setState((prev) => {
          const prevArticles = prev.uid === uid ? prev.articles : [];
          const hasCached = prevArticles.length > 0 || articlesRef.current.length > 0;
          return {
            uid,
            key: sessionKey,
            articles: prevArticles.length > 0 ? prevArticles : articlesRef.current,
            loading: false,
            loadError: hasCached
              ? 'Offline — showing cached articles.'
              : 'Could not load saved articles.',
            isOfflineCache: hasCached,
            actionError: prev.uid === uid ? prev.actionError : null,
            lastRemoved: prev.uid === uid ? prev.lastRemoved : null,
          };
        });
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [uid, sessionKey, clearUndoTimer]);

  const setArticlesAndCache = useCallback((targetUid, nextItems, extraUpdates = {}) => {
    articlesRef.current = nextItems;
    writeCachedArticles(targetUid, nextItems);
    setState((prev) => ({
      ...(prev.uid === targetUid ? prev : EMPTY_STATE),
      uid: targetUid,
      key: sessionKeyRef.current,
      articles: nextItems,
      loading: false,
      ...extraUpdates,
    }));
  }, []);

  const setArticleRead = useCallback(async (url, read) => {
    if (!uid || !url) return;
    const previous = articlesRef.current;
    const nextRead = Boolean(read);
    const updated = previous.map((item) =>
      item.url === url ? { ...item, read: nextRead } : item
    );
    setArticlesAndCache(uid, updated, { actionError: null });

    try {
      await setSavedArticleRead(uid, url, nextRead);
    } catch (error) {
      console.error('Error updating saved article read state:', error);
      if (activeUidRef.current === uid) {
        setArticlesAndCache(uid, previous, {
          actionError: 'Could not update article status.',
        });
      }
    }
  }, [uid, setArticlesAndCache]);

  const removeArticle = useCallback(async (article) => {
    if (!uid || !article?.url) return;
    const previous = articlesRef.current;
    const updated = previous.filter((item) => item.url !== article.url);

    clearUndoTimer();
    setArticlesAndCache(uid, updated, { actionError: null, lastRemoved: article });
    undoTimerRef.current = setTimeout(() => {
      setState((prev) => (prev.uid === uid ? { ...prev, lastRemoved: null } : prev));
      undoTimerRef.current = null;
    }, 5000);

    try {
      await removeSavedArticle(uid, article.url);
    } catch (error) {
      console.error('Error removing saved article:', error);
      if (activeUidRef.current === uid) {
        clearUndoTimer();
        setArticlesAndCache(uid, previous, {
          lastRemoved: null,
          actionError: 'Could not remove saved article.',
        });
      }
    }
  }, [uid, setArticlesAndCache, clearUndoTimer]);

  const undoRemove = useCallback(async () => {
    if (!uid || !lastRemoved) return;
    const articleToRestore = lastRemoved;
    clearUndoTimer();

    const updated = parseSavedArticles([articleToRestore, ...articlesRef.current]);
    setArticlesAndCache(uid, updated, { lastRemoved: null, actionError: null });

    try {
      await restoreSavedArticle(uid, articleToRestore);
    } catch (error) {
      console.error('Error restoring saved article:', error);
      if (activeUidRef.current === uid) {
        setState((prev) => (
          prev.uid === uid
            ? { ...prev, actionError: 'Could not restore saved article.' }
            : prev
        ));
      }
    }
  }, [uid, lastRemoved, setArticlesAndCache, clearUndoTimer]);

  const dismissActionError = useCallback(() => {
    setState((prev) => ({ ...prev, actionError: null }));
  }, []);

  const retry = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  const unreadCount = useMemo(
    () => articles.reduce((count, item) => count + (item.read ? 0 : 1), 0),
    [articles]
  );

  return {
    articles,
    unreadCount,
    loading,
    loadError,
    isOfflineCache,
    actionError,
    lastRemoved,
    setArticleRead,
    removeArticle,
    undoRemove,
    dismissActionError,
    retry,
  };
}
