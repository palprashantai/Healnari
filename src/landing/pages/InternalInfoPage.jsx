import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import Header from '../components/Header.jsx';
import ProviderHeader from '../components/ProviderHeader.jsx';
import Footer from '../components/Footer.jsx';
import ProviderFooter from '../components/ProviderFooter.jsx';
import WhatAreYouDealingWith from '../components/WhatAreYouDealingWith.jsx';
import Conditions from '../components/Conditions.jsx';
import HowItWorks from '../components/HowItWorks.jsx';
import HolisticApproach from '../components/HolisticApproach.jsx';
import Faq from '../components/Faq.jsx';
import LabTests from '../components/LabTests.jsx';
import ProviderBenefits from '../components/ProviderBenefits.jsx';
import ProviderCalculator from '../components/ProviderCalculator.jsx';
import DoctorAiShowcase from '../components/DoctorAiShowcase.jsx';
import DoctorShareShowcase from '../components/DoctorShareShowcase.jsx';
import BookingModal from '../../tools/BookingModal.jsx';
import AuthModal from '../../tools/AuthModal.jsx';
import ProviderApplyModal from '../components/ProviderApplyModal.jsx';

const DOCTOR_FAQS = [
  {
    q: 'Is there an onboarding fee or monthly subscription?',
    a: 'No. There is zero onboarding fee and no mandatory monthly software subscription. You apply, complete verification, and only pay a platform commission on eligible successful consultations.',
  },
  {
    q: 'How does the 10% platform commission work?',
    a: 'On eligible successful consultations, HealNari charges a 10% platform commission. For example, on a ₹1,000 consultation fee, the platform commission is ₹100 and your gross share is ₹900. Applicable gateway fees, taxes, refunds, and settlement timing follow the published commercial agreement.',
  },
  {
    q: 'What documents are required for verification?',
    a: 'Qualified practitioners submit their professional registration certificate (e.g., NMC, State Medical Council, or relevant professional council), degree credentials, and a valid government photo ID. Only verified and approved clinicians can accept eligible bookings.',
  },
  {
    q: 'Can I set my own availability and fees?',
    a: 'Yes. Verified doctors configure their own working hours, exceptions, leave windows, and consultation fees within platform guidelines from the Doctor Portal.',
  },
  {
    q: 'How are payouts handled?',
    a: 'Completed eligible consultations are recorded automatically in your doctor ledger and tracked in the Earnings & Payouts workspace.',
  },
];

function Breadcrumb({ items }) {
  return (
    <nav aria-label="Breadcrumb" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
      <ol className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#58685F]">
        {items.map((item, idx) => (
          <React.Fragment key={item.label}>
            {idx > 0 && <span aria-hidden="true" className="text-[#C8D9CE]">/</span>}
            {item.to ? (
              <Link to={item.to} className="hover:text-[#244C40] transition-colors">
                {item.label}
              </Link>
            ) : (
              <span className="text-[#26352F] font-semibold">{item.label}</span>
            )}
          </React.Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function PatientInfoPage({ page }) {
  const [bookingOpen, setBookingOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  const meta = {
    'health-concerns': {
      title: "Health Concerns Directory | HealNari",
      desc: "Explore women's healthcare concerns, specialties, and diagnostic support available through HealNari.",
      heading: "Health Concerns & Specialties",
      sub: "Browse conditions supported by verified specialists on HealNari.",
    },
    'how-it-works': {
      title: "How HealNari Works | Online Women's Healthcare",
      desc: "Learn how to find a verified doctor, book an online consultation, and access your care documents.",
      heading: "How HealNari Works",
      sub: "Simple, private, and structured care from booking to follow-up.",
    },
    about: {
      title: "About HealNari | Healthcare, with Care",
      desc: "HealNari is a digital women's healthcare platform connecting patients with verified professionals.",
      heading: "Healthcare, with Care.",
      sub: "A calm, trustworthy digital healthcare platform designed around women's health.",
    },
    faq: {
      title: "Frequently Asked Questions | HealNari",
      desc: "Answers to common questions about booking consultations, prescriptions, privacy, and cancellations.",
      heading: "Frequently Asked Questions",
      sub: "Clear answers about using HealNari for your healthcare consultations.",
    },
  }[page] || {
    title: 'HealNari',
    desc: "Women's healthcare consultations online.",
    heading: 'HealNari',
    sub: '',
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EC] font-sans">
      <Helmet>
        <title>{meta.title}</title>
        <meta name="description" content={meta.desc} />
      </Helmet>
      <Header onStartConsult={() => setBookingOpen(true)} onOpenAuth={() => setAuthOpen(true)} />
      <main className="flex-grow pb-16">
        <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: meta.heading }]} />
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8">
          <div className="max-w-3xl space-y-2.5">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#26352F] tracking-tight">
              {meta.heading}
            </h1>
            <p className="text-[#58685F] text-base sm:text-lg leading-relaxed">{meta.sub}</p>
          </div>
        </section>

        {page === 'health-concerns' && (
          <>
            <WhatAreYouDealingWith />
            <Conditions />
            <LabTests onBook={() => setBookingOpen(true)} />
          </>
        )}

        {page === 'how-it-works' && (
          <>
            <HowItWorks />
            <HolisticApproach />
            <Faq />
          </>
        )}

        {page === 'about' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                { title: 'Verified Clinicians', body: 'Every practitioner completes credential review and verification before becoming bookable.' },
                { title: 'Private by Design', body: 'Health records, prescriptions, and consultation notes are protected with strict role-based access.' },
                { title: 'Continuity of Care', body: 'Keep your appointments, digital prescriptions, and separate lifestyle plans organized in one portal.' },
              ].map((item) => (
                <div key={item.title} className="bg-white rounded-2xl border border-[#E5E9E3] p-6 space-y-2">
                  <h2 className="font-display text-lg font-bold text-[#26352F]">{item.title}</h2>
                  <p className="text-sm text-[#58685F] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
            <div className="bg-[#244C40] rounded-2xl p-8 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Ready to speak with a specialist?</h2>
                <p className="text-sm text-[#EBF1EE]/90 mt-1">Browse eligible doctors and book a convenient slot.</p>
              </div>
              <button
                onClick={() => setBookingOpen(true)}
                className="bg-white text-[#244C40] hover:bg-[#F6F4EC] font-semibold px-6 py-3 rounded-xl transition-colors shrink-0"
              >
                Book Consultation
              </button>
            </div>
          </section>
        )}

        {page === 'faq' && <Faq />}
      </main>
      <Footer />
      <BookingModal isOpen={bookingOpen} onClose={() => setBookingOpen(false)} />
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}

export function DoctorInfoPage({ page }) {
  const [applyOpen, setApplyOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  const meta = {
    benefits: {
      title: 'Doctor Benefits | HealNari For Doctors',
      desc: 'Explore online consultations, digital prescriptions, scheduling, and earnings tools for doctors on HealNari.',
      heading: 'Doctor Platform Benefits',
      sub: 'Everything eligible practitioners need to conduct digital consultations and manage their practice.',
    },
    commission: {
      title: 'Commission & Payouts | HealNari For Doctors',
      desc: 'Transparent 10% platform commission with zero onboarding fee and no mandatory monthly subscription.',
      heading: 'Commission & Payout Policy',
      sub: 'Simple, transparent commercial terms on eligible successful consultations.',
    },
    'how-it-works': {
      title: 'Doctor Onboarding & Verification | HealNari',
      desc: 'How registration, credential submission, verification, and activation work for doctors.',
      heading: 'Onboarding & Verification',
      sub: 'Clear steps from initial registration to accepting eligible bookings.',
    },
    faq: {
      title: 'Doctor FAQ | HealNari For Doctors',
      desc: 'Common questions about fees, 10% commission, verification, availability, and payouts.',
      heading: 'Doctor Frequently Asked Questions',
      sub: 'Straightforward answers about practicing on HealNari.',
    },
  }[page] || {
    title: 'HealNari For Doctors',
    desc: 'Practice on HealNari.',
    heading: 'For Doctors',
    sub: '',
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EC] font-sans">
      <Helmet>
        <title>{meta.title}</title>
        <meta name="description" content={meta.desc} />
      </Helmet>
      <ProviderHeader onApply={() => setApplyOpen(true)} onOpenAuth={() => setAuthOpen(true)} />
      <main className="flex-grow pb-16">
        <Breadcrumb items={[{ label: 'For Doctors', to: '/for-doctors' }, { label: meta.heading }]} />
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8">
          <div className="max-w-3xl space-y-2.5">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#26352F] tracking-tight">
              {meta.heading}
            </h1>
            <p className="text-[#58685F] text-base sm:text-lg leading-relaxed">{meta.sub}</p>
          </div>
        </section>

        {page === 'benefits' && (
          <>
            <ProviderBenefits />
            <DoctorAiShowcase onApply={() => setApplyOpen(true)} onOpenLogin={() => setAuthOpen(true)} />
            <DoctorShareShowcase onApply={() => setApplyOpen(true)} />
          </>
        )}

        {page === 'commission' && (
          <div className="space-y-10">
            <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl border border-[#E5E9E3] p-6">
                  <p className="text-xs font-semibold text-[#58685F] uppercase tracking-wider">Consultation Fee</p>
                  <p className="font-display text-3xl font-extrabold text-[#26352F] mt-2">₹1,000</p>
                  <p className="text-xs text-[#58685F] mt-1">Illustrative fee</p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E9E3] p-6">
                  <p className="text-xs font-semibold text-[#58685F] uppercase tracking-wider">Platform Commission (10%)</p>
                  <p className="font-display text-3xl font-extrabold text-[#824B45] mt-2">₹100</p>
                  <p className="text-xs text-[#58685F] mt-1">Eligible successful consults</p>
                </div>
                <div className="bg-[#EBF1EE] rounded-2xl border border-[#C8D9CE] p-6">
                  <p className="text-xs font-semibold text-[#244C40] uppercase tracking-wider">Doctor Gross Share</p>
                  <p className="font-display text-3xl font-extrabold text-[#244C40] mt-2">₹900</p>
                  <p className="text-xs text-[#58685F] mt-1">Before applicable taxes/gateway rules</p>
                </div>
              </div>
              <p className="text-xs text-[#58685F] mt-4 leading-relaxed">
                No onboarding fee and no mandatory monthly subscription. Applicable payment gateway charges, taxes, refunds, and settlement timing follow the published commercial agreement. Earnings are not guaranteed.
              </p>
            </section>
            <ProviderCalculator onApply={() => setApplyOpen(true)} commissionRate={10} />
          </div>
        )}

        {page === 'how-it-works' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
            {[
              { step: '01', title: 'Register', desc: 'Create your practitioner application with basic contact and specialty details.' },
              { step: '02', title: 'Submit Professional Credentials', desc: 'Upload your registration certificate, qualifications, and valid government photo ID.' },
              { step: '03', title: 'Complete Verification', desc: 'Our credentialing team reviews your submission. Only approved clinicians become active and bookable.' },
              { step: '04', title: 'Accept Eligible Bookings', desc: 'Configure your schedule, fees, and consultation availability, then begin seeing patients.' },
            ].map((item) => (
              <div key={item.step} className="bg-white rounded-2xl border border-[#E5E9E3] p-6 flex items-start gap-4">
                <span className="w-10 h-10 rounded-xl bg-[#EBF1EE] text-[#244C40] font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {item.step}
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-[#26352F]">{item.title}</h2>
                  <p className="text-sm text-[#58685F] mt-1 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </section>
        )}

        {page === 'faq' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
            {DOCTOR_FAQS.map((item, idx) => (
              <div key={item.q} className="bg-white rounded-2xl border border-[#E5E9E3] p-5">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  aria-expanded={openFaq === idx}
                  className="w-full flex items-center justify-between text-left font-bold text-[#26352F] text-sm sm:text-base gap-4"
                >
                  <span>{item.q}</span>
                  <span className="text-[#58685F] text-lg shrink-0">{openFaq === idx ? '−' : '+'}</span>
                </button>
                {openFaq === idx && (
                  <p className="text-sm text-[#58685F] mt-3 pt-3 border-t border-[#E5E9E3] leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </section>
        )}
      </main>
      <ProviderFooter />
      <ProviderApplyModal isOpen={applyOpen} onClose={() => setApplyOpen(false)} />
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
