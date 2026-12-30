import { useState, useEffect, useRef } from 'react';
import { generateDescription } from './groqApi';
import { useAuth } from './contexts/AuthContext';
import AuthModal from './components/AuthModal';
import QuickSaveToast from './components/QuickSaveToast';
import SavedArticlesSection from './components/SavedArticlesSection';
import { useSavedArticles } from './hooks/useSavedArticles';
import { saveUserAlternatives, getUserAlternatives, mergeAlternatives, addAlternative, removeAlternative } from './services/firestoreService';
import { Alternative } from '@rooshi/notube-shared';
import defaultAlternatives from '@rooshi/notube-shared/default_alternatives.json';

/**
 * Validates that an Alternative has all required fields
 * @param {Object} data - The alternative data to validate
 * @returns {boolean} - True if all required fields are present and non-empty
 */
const isValidAlternative = (data) => {
  if (!data) return false;

  const requiredFields = ['title', 'url', 'description', 'category'];
  return requiredFields.every(field => {
    const value = data[field];
    return value && typeof value === 'string' && value.trim().length > 0;
  });
};

/**
 * Compares two lists of alternatives to check if they're identical
 */
const areAlternativesEqual = (list1, list2) => {
  if (list1.length !== list2.length) return false;

  const set1 = new Set(list1.map(a => a.url || a.title));
  const set2 = new Set(list2.map(a => a.url || a.title));

  return set1.size === set2.size && [...set1].every(item => set2.has(item));
};



function SavedSitesPanel() {
  const [localItems, setLocalItems] = useState([]);
  const [allAlternatives, setAllAlternatives] = useState([]);
  const [newlyAdded, setNewlyAdded] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ show: false, alternative: null });
  const [syncModal, setSyncModal] = useState({ show: false, localItems: [], cloudItems: [] });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState(() =>
    new URLSearchParams(window.location.search).get('tab') === 'articles' ? 'articles' : 'sites'
  );
  const { currentUser, loading: authLoading, logout } = useAuth();
  const savedArticles = useSavedArticles(currentUser);
  const tabRefs = useRef({ sites: null, articles: null });
  const longPressTimer = useRef(null);
  const hasInitializedSync = useRef(false);
  const params = new URLSearchParams(window.location.search);
  const currentUrl = params.get('currentUrl');
  const currentTitle = params.get('currentTitle')?.trim() || currentUrl;
  const siteAlreadySaved = localItems.some(alt => alt.url === currentUrl);

  useEffect(() => {
    const onMessage = (event) => {
      const data = event.data;
      if (data?.type === 'NOTUBE_SET_TAB' && (data.tab === 'sites' || data.tab === 'articles')) {
        setActiveTab(data.tab);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'NOTUBE_TAB_CHANGED', tab: activeTab }, '*');
    }
  }, [activeTab]);

  const handleTabKeyDown = (event) => {
    const order = ['sites', 'articles'];
    const currentIndex = order.indexOf(activeTab);
    let nextTab = null;

    if (event.key === 'ArrowRight') {
      nextTab = order[(currentIndex + 1) % order.length];
    } else if (event.key === 'ArrowLeft') {
      nextTab = order[(currentIndex - 1 + order.length) % order.length];
    } else if (event.key === 'Home') {
      nextTab = order[0];
    } else if (event.key === 'End') {
      nextTab = order[order.length - 1];
    }

    if (nextTab) {
      event.preventDefault();
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  // Initial load from chrome.storage
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['localItems', 'userAlternatives'], (result) => {
        // Check if we have valid local items
        if (result.localItems && result.localItems.length > 0) {
          // Normal load - filter out invalid alternatives
          const validItems = result.localItems.filter(isValidAlternative);
          console.log(`Loaded local items: ${validItems.length} valid out of ${result.localItems.length} total`);
          setLocalItems(validItems);

          // Update storage if we filtered out any invalid items
          if (validItems.length !== result.localItems.length) {
            chrome.storage.local.set({ localItems: validItems });
          }
        } else if (result.userAlternatives && result.userAlternatives.length > 0) {
          // Migration from old version - filter out invalid alternatives
          const validItems = result.userAlternatives.filter(isValidAlternative);
          console.log(`Migrating user alternatives: ${validItems.length} valid`);
          setLocalItems(validItems);
          chrome.storage.local.set({ localItems: validItems });
        } else {
          // First run or empty: Load defaults
          console.log("Loading defaults:", defaultAlternatives.length);
          setLocalItems(defaultAlternatives);
          chrome.storage.local.set({ localItems: defaultAlternatives });
        }
        setStorageLoaded(true);
      });
    } else {
      // Fallback for non-Chrome environments (dev)
      setLocalItems(defaultAlternatives);
      setStorageLoaded(true);
    }
  }, []);

  // Sync with Firestore when user logs in
  useEffect(() => {
    async function syncFromCloud() {
      if (currentUser && storageLoaded && !hasInitializedSync.current) {
        hasInitializedSync.current = true;

        try {
          const cloudItems = await getUserAlternatives(currentUser.uid);

          // Check if this user has synced before on this device
          const storage = await new Promise(resolve => {
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
              chrome.storage.local.get(['lastSyncedUserId'], resolve);
            } else {
              resolve({});
            }
          });

          const isFirstSync = storage.lastSyncedUserId !== currentUser.uid;

          if (cloudItems.length === 0) {
            // Case 1: Cloud is empty -> Push local items to cloud automatically
            console.log('Cloud is empty, pushing local items');
            await saveUserAlternatives(currentUser.uid, localItems);
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
              chrome.storage.local.set({ lastSyncedUserId: currentUser.uid });
            }
          } else if (isFirstSync && !areAlternativesEqual(localItems, cloudItems)) {
            // Case 2: First time sync and data differs -> Show sync dialog
            console.log('First time sync with data conflict, showing dialog');
            setSyncModal({ show: true, localItems, cloudItems });
          } else {
            // Case 3: Subsequent sync or identical data -> Always use cloud data
            console.log('Subsequent sync or identical data, using cloud data');
            setLocalItems(cloudItems);
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
              chrome.storage.local.set({ localItems: cloudItems, lastSyncedUserId: currentUser.uid });
            }
          }
        } catch (error) {
          console.error("Error syncing with cloud:", error);
        }
      }
    }

    if (currentUser && storageLoaded) {
      syncFromCloud();
    } else if (!currentUser) {
      // Reset sync flag when user logs out
      hasInitializedSync.current = false;
    }
  }, [currentUser, localItems, storageLoaded]);

  const handleSyncChoice = async (choice) => {
    const { localItems: local, cloudItems: cloud } = syncModal;

    if (choice === 'cloud') {
      // Use cloud data (overwrite local)
      setLocalItems(cloud);
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ localItems: cloud, lastSyncedUserId: currentUser.uid });
      }
    } else if (choice === 'merge') {
      // Merge: Cloud wins conflicts, new local items added
      const merged = mergeAlternatives(local, cloud);
      setLocalItems(merged);
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ localItems: merged, lastSyncedUserId: currentUser.uid });
      }
      // Save merged back to cloud
      await saveUserAlternatives(currentUser.uid, merged);
    }

    setSyncModal({ show: false, localItems: [], cloudItems: [] });
  };

  useEffect(() => {
    // If there's a newly added item, show it at the top
    if (newlyAdded) {
      const combined = [newlyAdded, ...localItems.filter(a => a.url !== newlyAdded.url)];
      setAllAlternatives(combined);
    } else {
      // Normal shuffle behavior
      const combined = [...localItems];
      // Fisher-Yates shuffle
      for (let i = combined.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [combined[i], combined[j]] = [combined[j], combined[i]];
      }
      setAllAlternatives(combined);
    }
  }, [localItems, newlyAdded]);

  const getIcon = (category) => {
    switch (category) {
      case 'custom':
        return (
          <svg className="w-6 h-6 text-yellow-400 group-hover:text-yellow-300 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
      case 'photography':
        return (
          <svg className="w-6 h-6 text-indigo-400 group-hover:text-indigo-300 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        );
      case 'books':
        return (
          <svg className="w-6 h-6 text-indigo-400 group-hover:text-indigo-300 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
        );
      case 'software':
      default:
        return (
          <svg className="w-6 h-6 text-indigo-400 group-hover:text-indigo-300 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
        );
    }
  };

  const handleAddCurrentSite = async () => {
    if (storageLoaded && currentUrl && !siteAlreadySaved && !isGenerating) {
      // Set loading state
      setIsGenerating(true);

      try {
        // Generate AI description
        const description = await generateDescription(currentTitle, currentUrl);

        const alt = new Alternative();
        alt.setTitle(currentTitle);
        alt.setUrl(currentUrl);
        alt.setDescription(description);
        alt.setCategory('custom');

        const newAlt = alt.toObject();

        const updatedItems = [newAlt, ...localItems];
        setLocalItems(updatedItems);
        setNewlyAdded(newAlt); // Show at top until reload

        // Update local storage
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ localItems: updatedItems });
        }

        // Update cloud if logged in (atomic operation)
        if (currentUser) {
          try {
            await addAlternative(currentUser.uid, newAlt);
          } catch (error) {
            console.error('Error adding to cloud:', error);
          }
        }
      } catch (error) {
        console.error('Error adding site:', error);
      } finally {
        setIsGenerating(false);
      }
    }
  };

  const handleLongPressStart = (alt, e) => {
    e.preventDefault();
    longPressTimer.current = setTimeout(() => {
      setDeleteModal({ show: true, alternative: alt });
    }, 500); // 500ms long press
  };

  const handleLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleDelete = async () => {
    if (deleteModal.alternative) {
      const updatedItems = localItems.filter(
        alt => alt.url !== deleteModal.alternative.url
      );
      setLocalItems(updatedItems);

      // Update local storage
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ localItems: updatedItems });
      }

      // Clear newly added if it was just deleted
      if (newlyAdded && newlyAdded.url === deleteModal.alternative.url) {
        setNewlyAdded(null);
      }

      // Update cloud if logged in (atomic operation)
      if (currentUser) {
        try {
          await removeAlternative(currentUser.uid, deleteModal.alternative);
        } catch (error) {
          console.error('Error removing from cloud:', error);
        }
      }
    }
    setDeleteModal({ show: false, alternative: null });
  };

  const handleCancelDelete = () => {
    setDeleteModal({ show: false, alternative: null });
  };

  return (
    <div className="w-full h-screen bg-slate-900 text-slate-50 p-4 relative overflow-hidden font-sans selection:bg-indigo-500/30">
      {/* Background Gradients */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[70%] h-[40%] bg-indigo-600/20 rounded-full blur-[80px]" />
        <div className="absolute top-[40%] -right-[10%] w-[60%] h-[40%] bg-violet-600/20 rounded-full blur-[80px]" />
      </div>

      <div className="relative z-10 flex flex-col h-full">
        {/* Header */}
        <header className="mb-4 text-center relative shrink-0">
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-violet-400 tracking-tight">
            NoTube
          </h1>
          <p className="text-slate-400 text-sm mt-1 font-medium">Focus on what matters</p>

          {/* Auth Button */}
          <div className="absolute left-0 top-0">
            {currentUser ? (
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-300 text-xs font-bold border border-indigo-500/30">
                  {(currentUser.email?.[0] || 'U').toUpperCase()}
                </div>
                <button
                  onClick={logout}
                  className="text-xs text-slate-400 hover:text-white transition-colors"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="text-xs font-medium text-indigo-300 hover:text-indigo-200 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-1.5 rounded-lg transition-colors border border-indigo-500/20"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <div
          role="tablist"
          aria-label="NoTube sections"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-2 border-b border-white/10 mb-4 shrink-0"
        >
          <button
            ref={(el) => { tabRefs.current.sites = el; }}
            type="button"
            role="tab"
            id="tab-sites"
            aria-selected={activeTab === 'sites'}
            tabIndex={activeTab === 'sites' ? 0 : -1}
            onClick={() => setActiveTab('sites')}
            className="relative py-2.5 px-3 text-sm font-medium text-slate-400 hover:text-slate-200 aria-selected:text-indigo-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 aria-selected:after:content-[''] aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:border-b-2 aria-selected:after:border-indigo-400"
          >
            Saved Sites
          </button>
          <button
            ref={(el) => { tabRefs.current.articles = el; }}
            type="button"
            role="tab"
            id="tab-articles"
            aria-selected={activeTab === 'articles'}
            tabIndex={activeTab === 'articles' ? 0 : -1}
            onClick={() => setActiveTab('articles')}
            className="relative py-2.5 px-3 text-sm font-medium text-slate-400 hover:text-slate-200 aria-selected:text-indigo-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 aria-selected:after:content-[''] aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:border-b-2 aria-selected:after:border-indigo-400 flex items-center justify-center gap-2"
          >
            <span>Saved Articles</span>
            {currentUser && savedArticles.unreadCount > 0 && (
              <span className="px-1.5 py-0.5 text-[11px] leading-none font-semibold rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-500/30">
                {savedArticles.unreadCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col">
          <div
            role="tabpanel"
            id="panel-sites"
            aria-labelledby="tab-sites"
            hidden={activeTab !== 'sites'}
            className="flex-1 min-h-0 flex flex-col"
          >
            {currentUrl && (
              <button
                type="button"
                onClick={handleAddCurrentSite}
                disabled={!storageLoaded || siteAlreadySaved || isGenerating}
                className="self-end mb-4 px-3 py-2 text-sm font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                {isGenerating ? 'Adding site…' : siteAlreadySaved ? 'Site already saved' : 'Add current site'}
              </button>
            )}

            {/* List */}
            <div className="flex-1 overflow-y-auto space-y-4 pb-6 scrollbar-hide">
              {allAlternatives.map((alt, index) => (
                <a
                  key={alt.title}
                  href={alt.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block p-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-indigo-500/30 transition-all duration-300 ease-out hover:shadow-lg hover:shadow-indigo-500/10 hover:-translate-y-0.5"
                  style={{ animationDelay: `${index * 50}ms` }}
                  onMouseDown={(e) => handleLongPressStart(alt, e)}
                  onMouseUp={handleLongPressEnd}
                  onMouseLeave={handleLongPressEnd}
                  onTouchStart={(e) => handleLongPressStart(alt, e)}
                  onTouchEnd={handleLongPressEnd}
                >
                  <div className="flex items-start space-x-4">
                    <div className="flex-shrink-0 p-2.5 bg-indigo-500/10 rounded-lg group-hover:bg-indigo-500/20 transition-colors duration-300">
                      {getIcon(alt.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-base font-semibold text-slate-100 group-hover:text-indigo-200 transition-colors truncate">
                        {alt.title}
                      </h3>
                      <p className="text-sm text-slate-400 group-hover:text-slate-300 transition-colors line-clamp-2 mt-0.5">
                        {alt.description}
                      </p>
                    </div>
                    <div className="self-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                      <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>

          <div
            role="tabpanel"
            id="panel-articles"
            aria-labelledby="tab-articles"
            hidden={activeTab !== 'articles'}
            className="flex-1 min-h-0 flex flex-col"
          >
            <SavedArticlesSection
              currentUser={currentUser}
              authLoading={authLoading}
              articles={savedArticles.articles}
              loading={savedArticles.loading}
              loadError={savedArticles.loadError}
              isOfflineCache={savedArticles.isOfflineCache}
              actionError={savedArticles.actionError}
              lastRemoved={savedArticles.lastRemoved}
              onSetRead={savedArticles.setArticleRead}
              onRemove={savedArticles.removeArticle}
              onUndoRemove={savedArticles.undoRemove}
              onDismissActionError={savedArticles.dismissActionError}
              onRetry={savedArticles.retry}
              onOpenAuth={() => setIsAuthModalOpen(true)}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 pt-4 border-t border-white/10 shrink-0">
          <button
            onClick={() => window.parent.postMessage({ type: 'CLOSE_NOTUBE_POPUP' }, '*')}
            className="w-full py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl font-medium transition-all duration-200 border border-white/5 hover:border-white/10 flex items-center justify-center space-x-2 group"
          >
            <span>Close Extension</span>
            <svg className="w-4 h-4 group-hover:rotate-90 transition-transform duration-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>



      {/* Sync Confirmation Modal */}
      {syncModal.show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-800 rounded-2xl border border-white/10 p-6 max-w-sm w-full shadow-2xl shadow-black/50 animate-scaleIn">
            <div className="flex items-start space-x-3 mb-4">
              <div className="flex-shrink-0 p-2 bg-indigo-500/20 rounded-lg">
                <svg className="w-6 h-6 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-slate-100 mb-1">Sync Conflict</h3>
                <p className="text-sm text-slate-400">
                  Cloud data found. How would you like to proceed?
                </p>
              </div>
            </div>
            <div className="flex flex-col space-y-3 mt-6">
              <button
                onClick={() => handleSyncChoice('cloud')}
                className="w-full py-2.5 px-4 bg-red-500/20 hover:bg-red-500/30 text-red-300 hover:text-red-200 rounded-lg font-medium transition-all duration-200 border border-red-500/30 hover:border-red-500/50"
              >
                Use cloud data
              </button>
              <button
                onClick={() => handleSyncChoice('merge')}
                className="w-full py-2.5 px-4 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 hover:text-indigo-200 rounded-lg font-medium transition-all duration-200 border border-indigo-500/30 hover:border-indigo-500/50"
              >
                Merge cloud and local data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModal.show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-800 rounded-2xl border border-white/10 p-6 max-w-sm w-full shadow-2xl shadow-black/50 animate-scaleIn">
            <div className="flex items-start space-x-3 mb-4">
              <div className="flex-shrink-0 p-2 bg-red-500/20 rounded-lg">
                <svg className="w-6 h-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-slate-100 mb-1">Delete Alternative?</h3>
                <p className="text-sm text-slate-400">
                  Are you sure you want to delete <span className="text-slate-200 font-medium">"{deleteModal.alternative?.title}"</span>? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex space-x-3 mt-6">
              <button
                onClick={handleCancelDelete}
                className="flex-1 py-2.5 px-4 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg font-medium transition-all duration-200 border border-white/5 hover:border-white/10"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="flex-1 py-2.5 px-4 bg-red-500/20 hover:bg-red-500/30 text-red-300 hover:text-red-200 rounded-lg font-medium transition-all duration-200 border border-red-500/30 hover:border-red-500/50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
    </div>
  );
}

function App() {
  const isQuickSave = new URLSearchParams(window.location.search).get('mode') === 'quickSave';
  if (isQuickSave) {
    return <QuickSaveToast />;
  }
  return <SavedSitesPanel />;
}

export default App;
