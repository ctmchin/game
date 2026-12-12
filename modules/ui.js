// ========================================================
// MODULE: ui.js
// Handles general user interface interactions.
// ========================================================

// We will import this later
// import { initPhysicsEngine } from './gacha.js';

function toggleSidebar() {
    document.querySelector('.sidebar').classList.toggle('open');
    document.getElementById('sidebar-overlay').classList.toggle('active');
}

function switchTab(tabId, event) {
    document.querySelectorAll('.module').forEach(mod => mod.classList.remove('active'));
    document.querySelectorAll('.nav-links a').forEach(link => link.classList.remove('active'));
    
    const target = document.getElementById(tabId);
    if (target) target.classList.add('active');
    if (event && event.target) event.target.classList.add('active');
    else document.querySelectorAll('.nav-links a').forEach(link => {
        if ((link.getAttribute('onclick') || '').includes("'" + tabId + "'")) link.classList.add('active');
    });
    
    if (window.innerWidth <= 768) {
        document.querySelector('.sidebar').classList.remove('open');
        document.getElementById('sidebar-overlay').classList.remove('active');
    }
    
    if (tabId === 'feature-home') {
        if (window.initHome) window.initHome();
    }
    if (tabId === 'feature-8') {
        if (window.initQuoteWall) window.initQuoteWall();
    }
    if (tabId === 'feature-10') {
        if (window.initChainWall) window.initChainWall();
    }
    if (tabId === 'feature-11') {
        if (window.initAiGallery) window.initAiGallery();
    }
    if (tabId === 'feature-9') {
        if (window.initSandbox) window.initSandbox();
    }
    if (tabId === 'feature-admin') {
        if (window.loadAdminDashboard) window.loadAdminDashboard();
    }
    if (tabId === 'feature-14') {
        if (window.loadLeaderboard) window.loadLeaderboard();
    }
    if (tabId === 'feature-5') {
        if (window.initBossGame) window.initBossGame();
    }
    if (tabId === 'feature-4') {
        if (window.initMatchGame) window.initMatchGame();
    }
    if (tabId === 'feature-reading') {
        // We will call this properly later
        if (window.initReading) window.initReading(); else if (window.startReadingTimer) window.startReadingTimer();
    }
    if (tabId === 'feature-12') {
        if (window.initPet) window.initPet();
    }
    if (tabId === 'feature-22') {
        if (window.initLiteraryCards) window.initLiteraryCards();
    }
    if (tabId === 'feature-23') {
        if (window.initQuotes) window.initQuotes();
    }
    if (tabId === 'feature-21') {
        if (window.initTranslation) window.initTranslation();
    } else if (window.stopTranslationTimer) window.stopTranslationTimer();
    if (tabId === 'feature-19') {
        if (window.initArticleQuiz) window.initArticleQuiz();
    }
    if (tabId === 'feature-20') {
        if (window.initReview) window.initReview();
    }
    if (tabId === 'feature-24') {
        if (window.initEvidence) window.initEvidence();
    }
    if (tabId === 'feature-13') {
        if (window.initGacha) window.initGacha();
    }
}

// ========================================================
// THE FIX: Make the functions called by HTML public again.
// ========================================================
window.toggleSidebar = toggleSidebar;
window.switchTab = switchTab;
