import { doc, setDoc, getDoc, arrayUnion, arrayRemove, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { Alternative } from '@rooshi/notube-shared';

const MAX_SAVED_ARTICLES = 200;

const parseSavedAt = (value) => {
    if (typeof value === 'string') {
        const ms = Date.parse(value);
        if (!Number.isNaN(ms)) return new Date(ms).toISOString();
    }
    if (value && typeof value.toDate === 'function') {
        return value.toDate().toISOString();
    }
    return new Date().toISOString();
};

const normalizeSavedArticle = (data) => {
    if (!data || typeof data.url !== 'string') return null;
    const url = data.url.trim();
    if (!url) return null;

    let fallbackSource = 'Saved';
    try {
        fallbackSource = new URL(url).hostname.replace(/^www\./, '') || 'Saved';
    } catch {
        // Keep default fallback
    }

    const title = typeof data.title === 'string' && data.title.trim()
        ? data.title.trim()
        : url;
    const description = typeof data.description === 'string'
        ? data.description.trim().slice(0, 280)
        : '';
    const source = typeof data.source === 'string' && data.source.trim()
        ? data.source.trim()
        : fallbackSource;
    const imageUrl = typeof data.imageUrl === 'string' && data.imageUrl.trim()
        ? data.imageUrl.trim()
        : null;

    return {
        url,
        title,
        description,
        source,
        imageUrl,
        savedAt: parseSavedAt(data.savedAt),
        read: Boolean(data.read),
    };
};

const capSavedArticles = (list) => {
    const unread = [];
    const read = [];
    for (const item of list) {
        if (item.read) {
            read.push(item);
        } else {
            unread.push(item);
        }
    }
    const remainingSlots = Math.max(0, MAX_SAVED_ARTICLES - unread.length);
    const trimmed = [...unread, ...read.slice(0, remainingSlots)];
    trimmed.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
    return trimmed;
};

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
 * Converts data to Alternative object, returns null if invalid
 * @param {Object} data - The alternative data
 * @returns {Object|null} - Alternative object or null if invalid
 */
const toAlternativeObject = (data) => {
    if (!isValidAlternative(data)) {
        console.warn('Invalid alternative data, skipping:', data);
        return null;
    }

    const alt = new Alternative();
    alt.setTitle(data.title);
    alt.setUrl(data.url);
    alt.setDescription(data.description);
    alt.setCategory(data.category);
    alt.setBypassPaywall(data.bypassPaywall || false);
    return alt.toObject();
};

export const saveUserAlternatives = async (userId, alternatives) => {
    if (!userId) return;
    try {
        // Sanitize data using the shared model and filter out invalid alternatives
        const sanitizedAlternatives = alternatives
            .map(toAlternativeObject)
            .filter(alt => alt !== null);

        await setDoc(doc(db, 'users', userId), {
            alternatives: sanitizedAlternatives,
            lastUpdated: new Date()
        }, { merge: true });
    } catch (error) {
        console.error("Error saving alternatives to Firestore:", error);
        throw error;
    }
};

export const getUserAlternatives = async (userId) => {
    if (!userId) return [];
    try {
        const docRef = doc(db, 'users', userId);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
            const data = docSnap.data().alternatives || [];
            // Ensure all fetched data conforms to the model and filter out invalid alternatives
            return data
                .map(toAlternativeObject)
                .filter(alt => alt !== null);
        } else {
            return [];
        }
    } catch (error) {
        console.error("Error fetching alternatives from Firestore:", error);
        throw error;
    }
};

/**
 * Merges local and cloud alternatives.
 * Cloud items take precedence for conflicts (same URL).
 * Local items are added only if they are not present in the cloud list.
 * This matches the Flutter app's merge behavior.
 */
export const mergeAlternatives = (localAlternatives, cloudAlternatives) => {
    const mergedMap = new Map();

    // 1. Add all cloud items (they win conflicts)
    cloudAlternatives.forEach(item => {
        const key = item.url || item.title;
        if (key) {
            mergedMap.set(key, item);
        }
    });

    // 2. Add local items only if they don't exist in cloud
    localAlternatives.forEach(item => {
        const key = item.url || item.title;
        if (key && !mergedMap.has(key)) {
            mergedMap.set(key, item);
        }
    });

    return Array.from(mergedMap.values());
};

/**
 * Adds a single alternative to the user's cloud data using arrayUnion
 */
export const addAlternative = async (userId, alternative) => {
    if (!userId) return;
    try {
        const sanitized = toAlternativeObject(alternative);
        if (!sanitized) {
            console.warn('Cannot add invalid alternative');
            return;
        }

        await setDoc(doc(db, 'users', userId), {
            alternatives: arrayUnion(sanitized),
            lastUpdated: new Date()
        }, { merge: true });

        console.log('Added alternative to Firestore');
    } catch (error) {
        console.error('Error adding alternative to Firestore:', error);
        throw error;
    }
};

/**
 * Removes a single alternative from the user's cloud data using arrayRemove
 */
export const removeAlternative = async (userId, alternative) => {
    if (!userId) return;
    try {
        const sanitized = toAlternativeObject(alternative);
        if (!sanitized) {
            console.warn('Cannot remove invalid alternative');
            return;
        }

        await setDoc(doc(db, 'users', userId), {
            alternatives: arrayRemove(sanitized)
        }, { merge: true });

        console.log('Removed alternative from Firestore');
    } catch (error) {
        console.error('Error removing alternative from Firestore:', error);
        throw error;
    }
};

export const saveArticle = async (userId, articleData) => {
    if (!userId) throw new Error('Must be signed in to save articles');

    const normalized = normalizeSavedArticle({
        ...articleData,
        savedAt: new Date().toISOString(),
        read: false,
    });
    if (!normalized) {
        throw new Error('Invalid article URL');
    }

    const userDocRef = doc(db, 'users', userId);
    return runTransaction(db, async (transaction) => {
        const docSnap = await transaction.get(userDocRef);
        const rawExisting = docSnap.exists() ? (docSnap.data().savedArticles || []) : [];
        const existing = Array.isArray(rawExisting)
            ? rawExisting.map(normalizeSavedArticle).filter(Boolean)
            : [];

        const previous = existing.find((item) => item.url === normalized.url) || null;
        const filtered = existing.filter((item) => item.url !== normalized.url);
        const next = capSavedArticles([normalized, ...filtered]);

        transaction.set(userDocRef, {
            savedArticles: next,
            lastUpdated: new Date(),
        }, { merge: true });

        return {
            article: normalized,
            previous,
            alreadyExisted: Boolean(previous),
        };
    });
};

export const removeSavedArticle = async (userId, url) => {
    if (!userId || !url) return;

    const userDocRef = doc(db, 'users', userId);
    await runTransaction(db, async (transaction) => {
        const docSnap = await transaction.get(userDocRef);
        const rawExisting = docSnap.exists() ? (docSnap.data().savedArticles || []) : [];
        const existing = Array.isArray(rawExisting)
            ? rawExisting.map(normalizeSavedArticle).filter(Boolean)
            : [];
        const next = existing.filter((item) => item.url !== url);

        transaction.set(userDocRef, {
            savedArticles: next,
            lastUpdated: new Date(),
        }, { merge: true });
    });
};

export const restoreSavedArticle = async (userId, previousArticle) => {
    if (!userId) return;
    const normalized = normalizeSavedArticle(previousArticle);
    if (!normalized) return;

    const userDocRef = doc(db, 'users', userId);
    await runTransaction(db, async (transaction) => {
        const docSnap = await transaction.get(userDocRef);
        const rawExisting = docSnap.exists() ? (docSnap.data().savedArticles || []) : [];
        const existing = Array.isArray(rawExisting)
            ? rawExisting.map(normalizeSavedArticle).filter(Boolean)
            : [];
        const filtered = existing.filter((item) => item.url !== normalized.url);
        const next = capSavedArticles([normalized, ...filtered]);

        transaction.set(userDocRef, {
            savedArticles: next,
            lastUpdated: new Date(),
        }, { merge: true });
    });
};
