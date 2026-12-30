import { useState } from 'react';
import { formatSavedDate } from '../utils/savedArticles';

function ArticleThumbnail({ src, alt }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-14 h-14 rounded-lg object-cover shrink-0 bg-slate-800 border border-white/10"
    />
  );
}

function UnreadArticleCard({ article, onSetRead, onRemove }) {
  const savedDate = formatSavedDate(article.savedAt);
  const markRead = () => onSetRead(article.url, true);

  return (
    <article className="group flex items-start gap-2 p-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-indigo-500/30 transition-all duration-200">
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={markRead}
        onAuxClick={(event) => {
          if (event.button === 1) markRead();
        }}
        className="flex-1 min-w-0 flex items-start gap-3 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs mb-1 min-w-0">
            <span className="font-medium text-indigo-300 truncate">{article.source}</span>
            {savedDate && (
              <>
                <span className="text-slate-600 shrink-0" aria-hidden="true">·</span>
                <span className="text-slate-500 shrink-0">{savedDate}</span>
              </>
            )}
          </div>
          <h3 className="text-sm font-semibold text-slate-100 group-hover:text-indigo-200 transition-colors line-clamp-2 leading-snug">
            {article.title}
          </h3>
          {article.description && (
            <p className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors line-clamp-2 mt-1">
              {article.description}
            </p>
          )}
        </div>
        <ArticleThumbnail src={article.imageUrl} alt="" />
      </a>

      <div className="flex flex-col gap-1 shrink-0">
        <button
          type="button"
          onClick={markRead}
          aria-label={`Mark "${article.title}" as read`}
          title="Mark as read"
          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/15 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onRemove(article)}
          aria-label={`Remove "${article.title}"`}
          title="Remove saved article"
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/15 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </article>
  );
}

function ReadArticleCard({ article, onSetRead, onRemove }) {
  const savedDate = formatSavedDate(article.savedAt);

  return (
    <article className="group flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.07] hover:border-white/15 transition-colors">
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-1 min-w-0 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <div className="flex items-center gap-1.5 text-[11px] mb-0.5 min-w-0">
          <span className="font-medium text-indigo-300/80 truncate">{article.source}</span>
          {savedDate && (
            <>
              <span className="text-slate-600 shrink-0" aria-hidden="true">·</span>
              <span className="text-slate-500 shrink-0">{savedDate}</span>
            </>
          )}
        </div>
        <h3 className="text-xs font-medium text-slate-300 group-hover:text-slate-100 transition-colors line-clamp-2 leading-snug">
          {article.title}
        </h3>
      </a>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onSetRead(article.url, false)}
          aria-label={`Mark "${article.title}" as unread`}
          title="Mark as unread"
          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-indigo-500/15 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onRemove(article)}
          aria-label={`Remove "${article.title}"`}
          title="Remove saved article"
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/15 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </article>
  );
}

export default function SavedArticlesSection({
  currentUser,
  authLoading,
  articles,
  loading,
  loadError,
  isOfflineCache,
  actionError,
  lastRemoved,
  onSetRead,
  onRemove,
  onUndoRemove,
  onDismissActionError,
  onRetry,
  onOpenAuth,
}) {
  const [showReadOverride, setShowReadOverride] = useState(null);

  if (authLoading || (currentUser && loading && articles.length === 0)) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 gap-3">
        <svg className="w-6 h-6 text-indigo-400 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
        <p className="text-sm text-slate-400">Loading saved articles…</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="flex-1 flex items-center justify-center p-2">
        <div className="w-full rounded-2xl bg-white/5 border border-white/10 p-6 text-center">
          <div className="w-11 h-11 mx-auto mb-3 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-300">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
            </svg>
          </div>
          <h2 className="text-base font-semibold text-slate-100">
            Sign in to read your saved articles
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            Articles you save from Chrome or mobile sync automatically to your account.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-4 px-4 py-2 text-sm font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 rounded-lg border border-indigo-500/30 transition-colors"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (loadError && articles.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 gap-3">
        <p className="text-sm text-red-300">{loadError}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-sm font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 rounded-lg border border-indigo-500/30 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (articles.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10">
        {lastRemoved && (
          <div className="w-full mb-6 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800 border border-white/10 text-xs text-slate-200">
            <span>Removed article</span>
            <button
              type="button"
              onClick={onUndoRemove}
              className="font-medium text-indigo-300 hover:text-indigo-200 hover:underline"
            >
              Undo
            </button>
          </div>
        )}
        <div className="w-11 h-11 mb-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
        </div>
        <h2 className="text-base font-semibold text-slate-100">No saved articles yet</h2>
        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
          Click the NoTube icon on any page to save it for later.
        </p>
      </div>
    );
  }

  const unreadArticles = articles.filter((item) => !item.read);
  const readArticles = articles.filter((item) => item.read);
  const readExpanded = showReadOverride ?? (unreadArticles.length === 0);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {(isOfflineCache && loadError) && (
        <div className="mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 shrink-0">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={onRetry}
            className="font-medium text-amber-100 hover:underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div className="mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-200 shrink-0">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={onDismissActionError}
            aria-label="Dismiss error"
            className="p-0.5 text-red-200/80 hover:text-red-100"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {lastRemoved && (
        <div className="mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800 border border-white/10 text-xs text-slate-200 shrink-0">
          <span className="truncate">Removed article</span>
          <button
            type="button"
            onClick={onUndoRemove}
            className="font-medium text-indigo-300 hover:text-indigo-200 hover:underline shrink-0"
          >
            Undo
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-3 pb-4 scrollbar-hide">
        {unreadArticles.map((article) => (
          <UnreadArticleCard
            key={article.url}
            article={article}
            onSetRead={onSetRead}
            onRemove={onRemove}
          />
        ))}

        {unreadArticles.length === 0 && readArticles.length > 0 && (
          <div className="flex items-center justify-center">
            <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium text-emerald-300">
              All caught up
            </span>
          </div>
        )}

        {readArticles.length > 0 && (
          <div className={unreadArticles.length > 0 ? 'pt-1' : ''}>
            <button
              type="button"
              aria-expanded={readExpanded}
              onClick={() => setShowReadOverride(!readExpanded)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <span>Read ({readArticles.length})</span>
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${readExpanded ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {readExpanded && (
              <div className="mt-2 space-y-2">
                {readArticles.map((article) => (
                  <ReadArticleCard
                    key={article.url}
                    article={article}
                    onSetRead={onSetRead}
                    onRemove={onRemove}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
