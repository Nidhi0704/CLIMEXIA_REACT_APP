import { useState, useEffect, useRef, useCallback } from "react";
import { api, getToken } from "./api";
import { AppProvider, useApp } from './context/AppContext';

import Navbar from './components/Navbar';
import MobileDrawer from './components/MobileDrawer';
import CartDrawer from './components/CartDrawer';
import ProductModal from './components/ProductModal';
import AMCQuickModal from './components/AMCQuickModal';
import Toast from './components/Toast';
import Footer from './components/Footer';

import HomePage from './pages/HomePage';
import StorePage from './pages/StorePage';
import ServicesPage from './pages/ServicesPage';
import AMCPage from './pages/AMCPage';
import PartsPage from './pages/PartsPage';
import ProfilePage from './pages/ProfilePage';

function AppContent() {
  const { currentPage } = useApp();

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div>
      <Navbar />
      <MobileDrawer />
      <CartDrawer />
      <ProductModal />
      <AMCQuickModal />
      <Toast />
      {currentPage === 'home' && <HomePage />}
      {currentPage === 'store' && <StorePage />}
      {currentPage === 'svcs' && <ServicesPage />}
      {currentPage === 'amc' && <AMCPage />}
      {currentPage === 'parts' && <PartsPage />}
      {currentPage === 'profile' && <ProfilePage />}
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}