// 게시판(ohdlet) — 시작(입구): window 노출(onclick 속성용). ohdlet.html 안의 스크립트를 나눈 것(2026-12-12): 동작은 그대로.
import { db } from './firebase-config.js';
import { doc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { authReady } from './session.js';
import { SESSION, closeKeyboard, closeMobileMenu, closeModal, closePopup, handleModalClick, kbBackspace, kbInsert, modalNav, openModal, pwCancel, pwConfirm, toggleDark, toggleMobileMenu, toggleShift } from './ohdlet-core.js?v=202612120005';
import { filterPosts, goHome, manualRefresh, navLogoClick, setLanguage, setSort, slideNext, slidePrev, slideTo, toggleAdmin, toggleLikeUI } from './ohdlet-board.js?v=202612120005';
import { cancelEdit, delAdminClass, editAdminUI, handleEditClick, handleFiles, handlePinClick, openDelete, resetAdminForm, saveAdminClass, submitPost, toggleClassStatus } from './ohdlet-posts.js?v=202612120005';

// ── window 노출 (onclick 속성 호환) ──
window.toggleDark = toggleDark;
window.toggleMobileMenu = toggleMobileMenu;
window.closeMobileMenu = closeMobileMenu;
window.setLanguage = setLanguage;
window.goHome = goHome;
window.navLogoClick = navLogoClick;
window.toggleAdmin = toggleAdmin;
window.manualRefresh = manualRefresh;
window.setSort = setSort;
window.filterPosts = filterPosts;
window.submitPost = submitPost;
window.cancelEdit = cancelEdit;
window.handleEditClick = handleEditClick;
window.openDelete = openDelete;
window.toggleLikeUI = toggleLikeUI;
window.handlePinClick = handlePinClick;
window.openModal = openModal;
window.closeModal = closeModal;
window.toggleSidebarDesc = function() {
  const desc = document.getElementById('sidebarDesc');
  const arrow = document.getElementById('sidebarDescArrow');
  desc.classList.toggle('collapsed');
  arrow.classList.toggle('open');
};
window.handleModalClick = handleModalClick;
window.modalNav = modalNav;
window.closePopup = closePopup;
window.pwConfirm = pwConfirm;
window.pwCancel = pwCancel;
window.handleFiles = handleFiles;
window.saveAdminClass = saveAdminClass;
window.resetAdminForm = resetAdminForm;
window.toggleClassStatus = toggleClassStatus;
window.editAdminUI = editAdminUI;
window.delAdminClass = delAdminClass;
window.kbInsert = kbInsert;
window.toggleShift = toggleShift;
window.kbBackspace = kbBackspace;
window.closeKeyboard = closeKeyboard;
window.slidePrev = slidePrev;
window.slideNext = slideNext;
window.slideTo = slideTo;

if (SESSION.id) {
  authReady().then(() => onSnapshot(doc(db, 'qna_threads', SESSION.id), snap => {
    const badge = document.getElementById('qnaBadge');
    if (badge) badge.classList.toggle('on', !!(snap.exists() && snap.data().unreadByStudent));
  }, () => {}));
}
