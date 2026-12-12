// ========================================================
// MODULE: auth.js
// Stable login flow with UID-based user persistence and teacher visibility.
// ========================================================

import { auth, db } from './firebase.js';
import { currentWeekId, effectiveWeeklyScore, mergeWeeklyScore } from './week.js';

const secureAccounts = {
    "admin_ctm": { pwd: "K7m@P9q#", role: "teacher", name: "CTM 老師" },
    "stu01": { pwd: "x4V!n8B", role: "student", name: "學生 01" },
    "stu02": { pwd: "m2C@z9L", role: "student", name: "學生 02" },
    "stu03": { pwd: "p5R#k3W", role: "student", name: "學生 03" },
    "stu04": { pwd: "t8J$y2N", role: "student", name: "學生 04" },
    "stu05": { pwd: "h3F%d7X", role: "student", name: "學生 05" },
    "stu06": { pwd: "q9M^b4C", role: "student", name: "學生 06" },
    "stu07": { pwd: "q9M^b4C", role: "student", name: "學生 07" },
    "stu08": { pwd: "q9M^b4C", role: "student", name: "學生 08" },
    "stu09": { pwd: "q9M^b4C", role: "student", name: "學生 09" },
    "stu10": { pwd: "q9M^b4C", role: "student", name: "學生 10" }
};

const teacherEmails = new Set([
    'ctmlwsss@gmail.com',
    'jimchanchin@gmail.com',
    'admin_ctm'
]);

function localProfileKey(uid) {
    return `game_profile_${uid}`;
}

function normalizeUser(input = {}) {
    const uid = String(input.uid || input.id || input.email || '').trim();
    const email = String(input.email || '').trim().toLowerCase();
    const displayName = input.displayName || input.name || (email ? email.split('@')[0] : '學生');
    const role = input.role || (teacherEmails.has(uid) || teacherEmails.has(email) ? 'teacher' : 'student');
    return { uid, email, displayName, role };
}

function readStoredProfile(uid) {
    try {
        if (!uid) return null;
        const raw = localStorage.getItem(localProfileKey(uid));
        return raw ? JSON.parse(raw) : null;
    } catch (error) {
        console.warn('readStoredProfile failed:', error);
        return null;
    }
}

function writeStoredProfile(profile) {
    try {
        if (!profile || !profile.uid) return;
        localStorage.setItem(localProfileKey(profile.uid), JSON.stringify(profile));
    } catch (error) {
        console.warn('writeStoredProfile failed:', error);
    }
}

let hydratedUid = null;
function hydrateProfile(profile) {
    if (!profile || !profile.uid) return;
    // A second login event for the same user must not overwrite points
    // earned since the first hydration with the older saved profile.
    if (hydratedUid === profile.uid && window.currentUser) return;
    hydratedUid = profile.uid;

    window.currentUser = {
        uid: profile.uid,
        email: profile.email || '',
        displayName: profile.displayName || '學生',
        role: profile.role || 'student'
    };

    window.userScore = Number(profile.score || 0);
    window.userCoins = Number(profile.coins || 0);
    // 上週（或未標週別的舊資料）的本週積分不帶入今週。
    window.weeklyWeek = currentWeekId();
    window.weeklyScore = effectiveWeeklyScore(profile, window.weeklyWeek);
    window.memos = Array.isArray(profile.memos) ? profile.memos : [];
    window.userItems = Array.isArray(profile.items) ? profile.items : [];
    window.userEmojis = Array.isArray(profile.emojis) ? profile.emojis : [];
    window.equippedEmoji = profile.equippedEmoji || '';
    window.userBags = Array.isArray(profile.bags) ? profile.bags : [];

    const loginScreen = document.getElementById('login-screen');
    const dashboard = document.getElementById('dashboard');
    if (loginScreen) loginScreen.classList.add('hidden');
    if (dashboard) dashboard.classList.remove('hidden');

    // Teacher accounts get the admin menu + section (both start hidden,
    // and switchTab only toggles .active, so hidden must be removed here).
    if (window.currentUser.role === 'teacher') {
        const adminMenu = document.getElementById('admin-menu');
        const adminSection = document.getElementById('feature-admin');
        if (adminMenu) adminMenu.classList.remove('hidden');
        if (adminSection) adminSection.classList.remove('hidden');
    }

    if (typeof window.updateScoreUI === 'function') {
        window.updateScoreUI();
    }
    if (typeof window.loadMemos === 'function') {
        window.loadMemos(profile.uid);
    }
    if (typeof window.renderQuizzes === 'function') {
        window.renderQuizzes();
    }
    // 登入後預設顯示首頁，避免主畫面一片空白令學生不知所措。
    if (typeof window.switchTab === 'function') {
        window.switchTab('feature-home');
    } else {
        document.querySelectorAll('.module').forEach(mod => mod.classList.toggle('active', mod.id === 'feature-home'));
        if (typeof window.initHome === 'function') window.initHome();
    }
}

async function ensureUserProfile(userInput) {
    const base = normalizeUser(userInput);
    if (!base.uid) return base;

    const stored = readStoredProfile(base.uid) || {};
    const fallback = {
        uid: base.uid,
        email: base.email || stored.email || '',
        displayName: base.displayName || stored.displayName || '學生',
        role: base.role || stored.role || 'student',
        score: Number(stored.score || 0),
        coins: Number(stored.coins || 0),
        weeklyScore: effectiveWeeklyScore(stored),
        weeklyWeek: currentWeekId(),
        memos: Array.isArray(stored.memos) ? stored.memos : [],
        items: Array.isArray(stored.items) ? stored.items : [],
        emojis: Array.isArray(stored.emojis) ? stored.emojis : [],
        equippedEmoji: stored.equippedEmoji || '',
        bags: Array.isArray(stored.bags) ? stored.bags : [],
        lastLogin: Date.now()
    };

    if (!db) {
        writeStoredProfile(fallback);
        return fallback;
    }

    let mergedProfile = null;
    try {
        const ref = db.collection('users').doc(base.uid);
        const snap = await ref.get();
        const cloud = snap.exists ? snap.data() : {};
        // The local cache is written synchronously on every points change,
        // so it can be newer than the cloud (refresh before the debounced
        // cloud save, or a failed cloud write). Prefer whichever is newer
        // for coins, and never let score go backwards. weeklyScore
        // only merges within the current week (see week.js), so last
        // week's score is never resurrected by the merge.
        const localIsNewer = Number(stored.updatedAt || 0) > Number(cloud.updatedAt || 0);
        const pick = (field) => localIsNewer && stored[field] !== undefined ? stored[field] : cloud[field];

        mergedProfile = {
            uid: base.uid,
            email: (base.email || cloud.email || stored.email || '').toLowerCase(),
            displayName: base.displayName || cloud.displayName || stored.displayName || '學生',
            role: base.role || cloud.role || stored.role || 'student',
            score: Math.max(Number(cloud.score || 0), Number(stored.score || 0)),
            coins: Number(pick('coins') ?? stored.coins ?? 0),
            ...mergeWeeklyScore(cloud, stored),
            memos: Array.isArray(pick('memos')) && pick('memos').length ? pick('memos') : (Array.isArray(stored.memos) ? stored.memos : []),
            items: Array.isArray(pick('items')) && pick('items').length ? pick('items') : (Array.isArray(stored.items) ? stored.items : []),
            emojis: Array.isArray(pick('emojis')) && pick('emojis').length ? pick('emojis') : (Array.isArray(stored.emojis) ? stored.emojis : []),
            equippedEmoji: pick('equippedEmoji') || stored.equippedEmoji || '',
            bags: Array.isArray(pick('bags')) && pick('bags').length ? pick('bags') : (Array.isArray(stored.bags) ? stored.bags : []),
            updatedAt: Math.max(Number(cloud.updatedAt || 0), Number(stored.updatedAt || 0)),
            lastLogin: Date.now()
        };
        const merged = mergedProfile;

        if (teacherEmails.has(merged.email)) {
            merged.role = 'teacher';
        }

        await ref.set(merged, { merge: true });
        writeStoredProfile(merged);
        return merged;
    } catch (error) {
        // e.g. Firestore rules reject manual-login (non-Firebase-auth)
        // accounts: keep the merged/local profile instead of dropping it.
        console.warn('ensureUserProfile failed:', error);
        const result = mergedProfile || fallback;
        writeStoredProfile(result);
        return result;
    }
}

async function handleLoginSuccess(user) {
    const safeUser = normalizeUser(user);
    if (!safeUser.uid) {
        console.warn('handleLoginSuccess called without uid');
        return;
    }

    const profile = await ensureUserProfile(safeUser);
    hydrateProfile(profile);
}

// Manual accounts (stu01, admin_ctm...) are not Firebase-authenticated,
// so Firestore rules that require request.auth != null reject every cloud
// read/write for them (score sync, walls, teacher dashboard). Give them an
// anonymous Firebase session first; the game profile still uses the manual
// uid as its document id. Requires Anonymous sign-in enabled in the
// Firebase console (Authentication > Sign-in method).
async function ensureFirebaseAuth() {
    if (!auth) return false;
    if (auth.currentUser) return true;
    try {
        await auth.signInAnonymously();
        return true;
    } catch (error) {
        console.warn('anonymous Firebase sign-in failed:', error);
        window.__firebaseAuthError = error && error.code ? error.code : String(error);
        return false;
    }
}

let manualLoginInProgress = false;
async function checkManualLogin() {
    if (manualLoginInProgress) return;
    try {
        const saved = sessionStorage.getItem('manualUser');
        if (!saved) return;
        manualLoginInProgress = true;
        await ensureFirebaseAuth();
        await handleLoginSuccess(JSON.parse(saved));
    } catch (error) {
        console.warn('manual session parse failed', error);
    } finally {
        manualLoginInProgress = false;
    }
}

function loginWithGoogle() {
    if (!auth || !firebase || !firebase.auth) {
        alert('Firebase 尚未準備完成，請重新整理頁面。');
        return;
    }

    const provider = new firebase.auth.GoogleAuthProvider();
    auth.languageCode = 'zh-HK';
    auth.signInWithPopup(provider).catch((error) => {
        console.error('Google Login Error:', error);
        alert('Google 登入失敗，請稍後再試。');
    });
}

async function loginManually() {
    const username = document.getElementById('username-input').value.trim();
    const password = document.getElementById('password-input').value.trim();

    if (secureAccounts[username] && secureAccounts[username].pwd === password) {
        const userObj = {
            displayName: secureAccounts[username].name,
            email: username + '@local',
            uid: username,
            role: secureAccounts[username].role
        };
        sessionStorage.setItem('manualUser', JSON.stringify(userObj));
        manualLoginInProgress = true;
        try {
            await ensureFirebaseAuth();
            await handleLoginSuccess(userObj);
        } finally {
            manualLoginInProgress = false;
        }
    } else {
        alert('❌ 帳號或密碼錯誤！');
    }
}

function logout() {
    if (auth && typeof auth.signOut === 'function') {
        auth.signOut().catch(() => {});
    }
    sessionStorage.removeItem('manualUser');
    window.location.reload();
}

window.saveUserProgress = async function (override = {}) {
    const current = window.currentUser || currentUser || {};
    if (!current.uid) return;
    if (typeof window.ensureCurrentWeek === 'function') window.ensureCurrentWeek();

    const profile = {
        uid: current.uid,
        email: (current.email || '').toLowerCase(),
        displayName: current.displayName || '學生',
        role: current.role || 'student',
        score: Number(window.userScore ?? 0),
        coins: Number(window.userCoins ?? 0),
        weeklyScore: Number(window.weeklyScore ?? 0),
        weeklyWeek: window.weeklyWeek || currentWeekId(),
        memos: Array.isArray(window.memos) ? window.memos : [],
        items: Array.isArray(window.userItems) ? window.userItems : [],
        emojis: Array.isArray(window.userEmojis) ? window.userEmojis : [],
        equippedEmoji: window.equippedEmoji || '',
        bags: Array.isArray(window.userBags) ? window.userBags : [],
        updatedAt: Date.now(),
        lastLogin: Date.now(),
        ...override,
        // Weekly fields always come from the rolled-over live state,
        // never from a stale override payload.
        weeklyScore: Number(window.weeklyScore ?? 0),
        weeklyWeek: window.weeklyWeek || currentWeekId()
    };

    writeStoredProfile(profile);
    if (db) {
        try {
            await db.collection('users').doc(current.uid).set(profile, { merge: true });
        } catch (error) {
            // Local cache already saved above; cloud may reject
            // manual-login accounts. Don't lose the session over it.
            console.warn('cloud save failed, kept local profile:', error);
        }
    }
    window.currentUser = { ...window.currentUser, ...profile };
    if (typeof currentUser !== 'undefined') currentUser = window.currentUser;
};

window.loadUserProgress = async function (uidOverride) {
    const targetUid = uidOverride || (window.currentUser && window.currentUser.uid);
    if (!targetUid) return;

    const stored = readStoredProfile(targetUid);
    const fromCloud = db ? (await db.collection('users').doc(targetUid).get()).data() : null;
    const profile = fromCloud || stored;
    if (profile) {
        hydrateProfile(profile);
    }
};

window.loginManually = loginManually;
window.loginWithGoogle = loginWithGoogle;
window.logout = logout;

auth.onAuthStateChanged((user) => {
    if (user && !user.isAnonymous) {
        const email = (user.email || '').toLowerCase();
        const isTeacher = teacherEmails.has(email) || teacherEmails.has(user.uid || '');
        handleLoginSuccess({
            displayName: user.displayName || 'Google User',
            email,
            uid: user.uid,
            role: isTeacher ? 'teacher' : 'student'
        });
    } else {
        checkManualLogin();
    }
});

