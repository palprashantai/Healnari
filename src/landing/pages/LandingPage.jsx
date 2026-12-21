import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header.jsx';
import Hero from '../components/Hero.jsx';
import WhatAreYouDealingWith from '../components/WhatAreYouDealingWith.jsx';
import Reveal from '../../components/Reveal.jsx';
import ScrollProgressBar from '../../components/ScrollProgressBar.jsx';
import PromoBanner from '../components/PromoBanner.jsx';
import LazyRender from '../../components/LazyRender.jsx';
import AppInstallToast from '../components/AppInstallToast.jsx';
import { apiFetch } from '../../lib/apiClient.js';

// Lazy load modals and heavy tools to drastically reduce main thread blocking (INP)
const BookingModal = lazy(() => import('../../tools/BookingModal.jsx'));
const SuccessModal = lazy(() => import('../../tools/SuccessModal.jsx'));
const AuthModal = lazy(() => import('../../tools/AuthModal.jsx'));
const ExitIntentModal = lazy(() => import('../components/ExitIntentModal.jsx'));
const FloatingCTA = lazy(() => import('../../tools/FloatingCTA.jsx'));

// Lazy load below-the-fold and modal components
const Stats = lazy(() => import('../components/Stats.jsx'));
const HowItWorks = lazy(() => import('../components/HowItWorks.jsx'));
const Conditions = lazy(() => import('../components/Conditions.jsx'));
const CareDiscovery = lazy(() => import('../components/CareDiscovery.jsx'));
const PcosDiagram = lazy(() => import('../components/PcosDiagram.jsx'));
const Doctors = lazy(() => import('../components/Doctors.jsx'));
const Outcomes = lazy(() => import('../components/Outcomes.jsx'));
const Testimonials = lazy(() => import('../components/Testimonials.jsx'));
const Faq = lazy(() => import('../components/Faq.jsx'));
const Footer = lazy(() => import('../components/Footer.jsx'));
const SymptomChecker = lazy(() => import('../../tools/SymptomChecker.jsx'));
const HealthTips = lazy(() => import('../../tools/HealthTips.jsx'));
const CycleTracker = lazy(() => import('../../tools/CycleTracker.jsx'));
const NewsletterSignup = lazy(() => import('../components/NewsletterSignup.jsx'));
const MobileAppSection = lazy(() => import('../components/MobileAppSection.jsx'));
const MobileAppPromoPopup = lazy(() => import('../components/MobileAppPromoPopup.jsx'));
const LabTests = lazy(() => import('../components/LabTests.jsx'));
const HolisticApproach = lazy(() => import('../components/HolisticApproach.jsx'));
const PatientAiShowcase = lazy(() => import('../components/PatientAiShowcase.jsx'));
const AiChatWidget = lazy(() => import('../../tools/AiChatWidget.jsx'));

function LandingPage() {
  const navigate = useNavigate();
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [isSymptomOpen, setIsSymptomOpen] = useState(false);
  const [isSuccessOpen, setIsSuccessOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [confirmedDetails, setConfirmedDetails] = useState(null);
  const [showMobileBar, setShowMobileBar] = useState(false);
  const [adminSettings, setAdminSettings] = useState(null);

  useEffect(() => {
    // Analytics
    
    // Analytics
    import('../../lib/analytics.js').then(({ trackEvent, AnalyticsEvents }) => {
      trackEvent(AnalyticsEvents.LANDING_VIEWED, { funnel: 'patient' });
    });

    // Dynamic SEO, OpenGraph & Structured Data Schema Injection
    const originalTitle = document.title;
    const docTitle = "Online Doctor Consultations | Multi-Specialty Telemedicine | HealNari";
    const docDesc = "Book 45-min video consultations with verified specialists. Multi-specialty telemedicine including Gynaecology, Endocrinology, Dermatology, Trichology, Clinical Nutrition, General Physician, and Yoga therapy. Personalized root-cause care with lab roadmap and 14-day free chat follow-up.";
    const docUrl = "https://healnari.vercel.app";

    document.title = docTitle;

    const updateMeta = (selector, content, attr = 'content') => {
      let el = document.querySelector(selector);
      const original = el ? el.getAttribute(attr) : null;
      if (el) el.setAttribute(attr, content);
      return { el, original };
    };

    const prevDesc = updateMeta('meta[name="description"]', docDesc);
    const prevOgTitle = updateMeta('meta[property="og:title"]', docTitle);
    const prevOgDesc = updateMeta('meta[property="og:description"]', docDesc);
    const prevOgUrl = updateMeta('meta[property="og:url"]', docUrl);
    const prevCanonical = updateMeta('link[rel="canonical"]', docUrl, 'href');

    // JSON-LD Structured Data Schema for Medical Clinic & Mobile Health Platform
    const schemaScript = document.createElement('script');
    schemaScript.type = 'application/ld+json';
    schemaScript.id = 'healnari-patient-schema';
    schemaScript.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "MedicalClinic",
      "name": "HealNari",
      "url": "https://healnari.vercel.app",
      "logo": "https://healnari.vercel.app/brand/logo-full.jpg",
      "description": "Multi-specialty digital healthcare platform connecting patients with qualified specialists across Gynaecology, Endocrinology, Dermatology, Trichology, Clinical Nutrition, General Physician, and Yoga therapy.",
      "medicalSpecialty": [
        "https://schema.org/Gynecologic",
        "https://schema.org/Endocrine",
        "https://schema.org/Dermatology",
        "https://schema.org/DietNutrition",
        "https://schema.org/PrimaryCarePhysician",
        "https://schema.org/PlasticSurgery"
      ],
      "availableService": [
        {
          "@type": "MedicalTest",
          "name": "Comprehensive Hormonal & Metabolic Blood Panels"
        },
        {
          "@type": "MedicalConsultation",
          "name": "Multi-Specialty Telemedicine Video Consultation"
        }
      ],
      "sameAs": [
        "https://www.instagram.com/healnarii/"
      ]
    });
    document.head.appendChild(schemaScript);

    // WebSite + BreadcrumbList schema for improved navigation and search presence
    const websiteSchema = document.createElement('script');
    websiteSchema.type = 'application/ld+json';
    websiteSchema.id = 'healnari-website-schema';
    websiteSchema.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebSite",
      "name": "HealNari",
      "url": "https://healnari.vercel.app/",
      "inLanguage": "en"
    });
    document.head.appendChild(websiteSchema);

    const breadcrumbSchema = document.createElement('script');
    breadcrumbSchema.type = 'application/ld+json';
    breadcrumbSchema.id = 'healnari-breadcrumb-schema';
    breadcrumbSchema.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "Home",
          "item": "https://healnari.vercel.app/"
        }
      ]
    });
    document.head.appendChild(breadcrumbSchema);

    const handleScroll = () => {
      setShowMobileBar(window.scrollY > 450);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    
    // Fetch landing settings
    apiFetch('/admin/public/landing-settings')
      .then(d => setAdminSettings(d))
      .catch(console.error);
      
    // Auto-open booking if requested via URL params
    const params = new URLSearchParams(window.location.search);
    const doctorParam = params.get('doctor') || params.get('book') || params.get('bookDoc');
    if (doctorParam) {
      openBooking(doctorParam);
    }
      
    return () => {
      document.title = originalTitle;
      if (prevDesc.el && prevDesc.original) prevDesc.el.setAttribute('content', prevDesc.original);
      if (prevOgTitle.el && prevOgTitle.original) prevOgTitle.el.setAttribute('content', prevOgTitle.original);
      if (prevOgDesc.el && prevOgDesc.original) prevOgDesc.el.setAttribute('content', prevOgDesc.original);
      if (prevOgUrl.el && prevOgUrl.original) prevOgUrl.el.setAttribute('content', prevOgUrl.original);
      if (prevCanonical.el && prevCanonical.original) prevCanonical.el.setAttribute('href', prevCanonical.original);
       window.removeEventListener('scroll', handleScroll);
      const existingSchema = document.getElementById('healnari-patient-schema');
      if (existingSchema) existingSchema.remove();
      const existingWebsite = document.getElementById('healnari-website-schema');
      if (existingWebsite) existingWebsite.remove();
      const existingBreadcrumb = document.getElementById('healnari-breadcrumb-schema');
      if (existingBreadcrumb) existingBreadcrumb.remove();
    };
  }, []);

  // Update SEO dynamically if configured in admin landing manager
  useEffect(() => {
    if (!adminSettings) return;
    const seo = adminSettings?.seoMetadata?.patient || adminSettings?.seoMetadata;
    if (seo?.metaTitle) {
      document.title = seo.metaTitle;
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) ogTitle.setAttribute('content', seo.metaTitle);
    }
    if (seo?.metaDesc) {
      const desc = document.querySelector('meta[name="description"]');
      if (desc) desc.setAttribute('content', seo.metaDesc);
      const ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) ogDesc.setAttribute('content', seo.metaDesc);
    }
  }, [adminSettings]);

  const openBooking = (docName = '') => {
    import('../../lib/analytics.js').then(({ trackEvent, AnalyticsEvents }) => {
      trackEvent(AnalyticsEvents.BOOKING_MODAL_OPENED, { doctor: docName, source: 'patient_landing' });
    });
    setSelectedDoctor(docName);
    setIsBookingOpen(true);
  };

  const closeBooking = () => {
    setIsBookingOpen(false);
    setSelectedDoctor('');
  };

  const handleBookingSuccess = (details) => {
    import('../../lib/analytics.js').then(({ trackEvent, AnalyticsEvents }) => {
      trackEvent(AnalyticsEvents.BOOKING_SUCCESS, { doctor: details?.doctor, appointmentId: details?.id });
    });
    setConfirmedDetails(details);
    setIsBookingOpen(false);
    setIsSuccessOpen(true);
  };

  const resetFlow = () => {
    setConfirmedDetails(null);
    setIsSuccessOpen(false);
  };

  // Smoothly scroll to anchor if URL has hash (e.g. /#conditions or /#how-it-works)
  useEffect(() => {
    const scrollToHash = () => {
      if (window.location.hash) {
        const targetId = window.location.hash.replace('#', '');
        const element = document.getElementById(targetId);
        if (element) {
          setTimeout(() => {
            element.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 150);
        }
      }
    };

    scrollToHash();
    window.addEventListener('hashchange', scrollToHash);
    return () => window.removeEventListener('hashchange', scrollToHash);
  }, []);

  const dynamicPricing = adminSettings?.pricingAmount || 799;

  return (
    <div className="min-h-screen flex flex-col font-sans selection:bg-brand-100 selection:text-brand-900 min-w-0 w-full max-w-[100vw]">
      <ScrollProgressBar />

      {adminSettings?.toggles?.showEmergencyBanner && (
        <PromoBanner text={adminSettings?.announcements?.emergencyText || "Emergency telemedicine slots are currently available."} type="emergency" />
      )}
      {(adminSettings?.toggles?.showPromoBanner !== false && adminSettings?.promoText) && (
        <PromoBanner text={adminSettings.promoText} type="promo" />
      )}

      <Header
        onStartConsult={() => openBooking('')} 
        onOpenAuth={() => setIsAuthOpen(true)}
      />
      
      <main className="flex-grow">
        <Hero 
          onStartConsult={() => openBooking('')} 
          onOpenChecker={() => navigate('/check-symptoms')} 
          title={adminSettings?.heroTitle}
          subtitle={adminSettings?.heroSubtitle}
        />
        
        {/* Problem-First Care Navigation Gateway — Rendered immediately on load */}
        <WhatAreYouDealingWith />

        <Suspense fallback={<div className="max-w-7xl mx-auto px-5 py-8"><div className="hn-skeleton h-32 w-full rounded-2xl" /></div>}>
          {adminSettings?.toggles?.showStats !== false && (
            <Reveal><Stats /></Reveal>
          )}

          {/* Multi-Specialty Exploration */}
          {adminSettings?.toggles?.showConditions !== false && (
            <Conditions />
          )}

          {/* Interactive Care Discovery / Guided Specialist Matching */}
          <CareDiscovery 
            onSelectSpecialty={() => {}}
            onStartConsult={openBooking}
          />

          {/* Featured Council-Verified Doctors across Specialties */}
          {adminSettings?.toggles?.showFeaturedDoctors !== false && (
            <Doctors onSelectDoctor={openBooking} />
          )}

          {/* How HealNari Care Works — 3 Simple Steps */}
          {adminSettings?.toggles?.showHowItWorks !== false && (
            <Reveal><HowItWorks /></Reveal>
          )}

          {/* HealNari Health Assistant — Lab Report Translation & Visit Prep */}
          {adminSettings?.toggles?.showAiShowcase !== false && (
            <PatientAiShowcase 
              onStartConsult={() => openBooking('')} 
              onOpenChecker={() => navigate('/check-symptoms')} 
            />
          )}

          {/* Holistic Multidisciplinary Care Protocol */}
          {adminSettings?.toggles?.showHolisticApproach !== false && (
            <Reveal><HolisticApproach /></Reveal>
          )}

          {/* Clinical Outcomes & Long-Term Evidence */}
          {adminSettings?.toggles?.showOutcomes !== false && (
            <Reveal><Outcomes /></Reveal>
          )}

          {adminSettings?.toggles?.showTestimonials !== false && (
            <Reveal><Testimonials reviews={adminSettings?.testimonials?.patient} /></Reveal>
          )}

          {adminSettings?.toggles?.showCycleTracker !== false && (
            <Reveal><CycleTracker /></Reveal>
          )}

          {adminSettings?.toggles?.showLabTests !== false && (
            <Reveal><LabTests onBook={openBooking} /></Reveal>
          )}

          {adminSettings?.toggles?.showHealthTips !== false && (
            <Reveal><HealthTips onStartConsult={() => openBooking('')} /></Reveal>
          )}

          {/* Final Conversion CTA Section */}
          {adminSettings?.toggles?.showPricing !== false && (
            <section className="max-w-6xl mx-auto px-5 md:px-8 py-12">
              <Reveal>
                <div className="relative overflow-hidden rounded-2xl bg-[#244C40] border border-[#1B3B31] px-6 py-12 sm:px-10 md:p-16 text-center text-white shadow-card">
                  <div className="relative z-10 space-y-5 max-w-2xl mx-auto">
                    <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 text-[#EBF1EE] text-xs font-semibold px-3.5 py-1 rounded-full uppercase tracking-wider">
                      Consultation starting at ₹{dynamicPricing}
                    </span>
                    <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold leading-tight text-white font-display">
                      Take the First Step Towards Better Women&apos;s Healthcare
                    </h2>
                    <p className="text-[#EBF1EE]/90 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
                      Connect with a verified specialist for a personalized video consultation, digital prescription, and follow-up support.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-3 justify-center items-center pt-2">
                      <button
                        onClick={() => openBooking('')}
                        className="w-full sm:w-auto bg-white text-[#244C40] hover:bg-[#F6F4EC] font-semibold px-7 py-3.5 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm sm:text-base"
                      >
                        <i className="fas fa-calendar-check"></i> Find Your Doctor
                      </button>
                      <button
                        onClick={() => setIsSymptomOpen(true)}
                        className="w-full sm:w-auto bg-white/10 hover:bg-white/15 border border-white/25 text-white font-semibold px-7 py-3.5 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm sm:text-base"
                      >
                        <i className="fas fa-heart-pulse"></i> Check Symptoms First
                      </button>
                    </div>

                    <div className="flex flex-wrap justify-center gap-5 pt-3 text-xs font-medium text-[#C8D9CE]">
                      <span className="flex items-center gap-1.5"><i className="fas fa-video"></i> Online Video Consult</span>
                      <span className="flex items-center gap-1.5"><i className="fas fa-shield-halved"></i> Private &amp; Encrypted</span>
                      <span className="flex items-center gap-1.5"><i className="fas fa-file-prescription"></i> Digital Prescription</span>
                    </div>
                  </div>
                </div>
              </Reveal>
            </section>
          )}

          {adminSettings?.toggles?.showFaq !== false && (
            <Reveal><Faq faqs={adminSettings?.faqs?.patient} /></Reveal>
          )}

          <Reveal><MobileAppSection variant="patient" /></Reveal>

          {adminSettings?.toggles?.showNewsletter !== false && (
            <Reveal><NewsletterSignup /></Reveal>
          )}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        <Footer />
      </Suspense>

      <Suspense fallback={null}>
        <MobileAppPromoPopup variant="patient" />
      </Suspense>

      {/* Floating WhatsApp / Call CTA */}
      {adminSettings?.toggles?.showFloatingCTA !== false && (
        <Suspense fallback={null}>
          <FloatingCTA onBook={openBooking} />
        </Suspense>
      )}

      {/* Floating Bottom Sticky Bar on Mobile (Natural Thumb Zone for Patients) */}
      {showMobileBar && (
        <div className="md:hidden fixed bottom-4 inset-x-4 z-40 animate-slide-up">
          <div className="bg-slate-900/95 backdrop-blur-lg border border-sand-200/40 rounded-2xl p-3 shadow-2xl flex items-center justify-between gap-3 text-white">
            <div className="min-w-0 pl-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-400 block">Next Slot: Today</span>
              <p className="text-xs font-bold text-slate-200 truncate">45-Min Detailed Video Call</p>
            </div>
            <button
              onClick={() => openBooking('')}
              className="bg-gradient-to-r from-aubergine-500 to-magenta-600 hover:from-aubergine-600 hover:to-magenta-700 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-md transition-transform hover:scale-105 shrink-0 flex items-center gap-1.5"
            >
              <i className="fas fa-stethoscope text-[10px]"></i> Book ₹{dynamicPricing}
            </button>
          </div>
        </div>
      )}

      {/* Booking Form Overlay */}
      {isBookingOpen && (
        <Suspense fallback={
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm">
            <div className="w-10 h-10 border-4 border-white/20 border-t-white rounded-full animate-spin"></div>
          </div>
        }>
          <BookingModal 
            selectedDoc={selectedDoctor} 
            onClose={closeBooking} 
            onSuccess={handleBookingSuccess} 
          />
        </Suspense>
      )}

      {/* Success Booking Overlay */}
      {isSuccessOpen && confirmedDetails && (
        <Suspense fallback={null}>
          <SuccessModal 
            details={confirmedDetails} 
            onClose={resetFlow} 
          />
        </Suspense>
      )}

      {/* Authentication Modal */}
      {isAuthOpen && (
        <Suspense fallback={null}>
          <AuthModal 
            onClose={() => setIsAuthOpen(false)} 
            onSuccess={() => setIsAuthOpen(false)}
          />
        </Suspense>
      )}

      {/* Dynamic Symptom Checker / Health Assessment Wizard */}
      {isSymptomOpen && (
        <Suspense fallback={null}>
          <SymptomChecker 
            onClose={() => setIsSymptomOpen(false)} 
            onBook={openBooking} 
          />
        </Suspense>
      )}

      {/* Exit Intent Lead Capture */}
      {!isBookingOpen && !isSuccessOpen && !isAuthOpen && !isSymptomOpen && (
        <Suspense fallback={null}>
          <ExitIntentModal />
        </Suspense>
      )}

      {/* Install-the-app prompt */}
      {!isBookingOpen && !isSuccessOpen && !isAuthOpen && !isSymptomOpen && (
        <AppInstallToast />
      )}

      {/* AI Assistant */}
      <Suspense fallback={null}>
        <AiChatWidget context="landing" />
      </Suspense>
    </div>
  );
}

export default LandingPage;
