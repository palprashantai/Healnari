import React, { useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import Header from '../components/Header.jsx';
import Footer from '../components/Footer.jsx';

const policies = {
  'terms': {
    title: 'Terms of Service',
    seoTitle: 'Terms of Service & Clinical Care Policies | HealNari',
    seoDescription: 'Read the HealNari Terms of Service, clinical consultation guidelines, payment policies, user responsibilities, and emergency care notices.',
    updated: 'August 18, 2026',
    content: (
      <div className="space-y-6 text-slate-700 leading-relaxed">
        <p>Welcome to HealNari. These Terms of Service ("Terms") govern your access to and use of our telemedicine platform, services, and website. By creating an account or accessing our platform, you agree to be bound by these Terms.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">1. Medical Disclaimer (Not for Emergencies)</h3>
        <p><strong>CRITICAL:</strong> HealNari provides digital health consultations and structured wellness protocols. The content on this platform is for informational purposes only. Our services are <strong>NOT</strong> a substitute for emergency care or local emergency medical services. If you are experiencing acute pain, severe bleeding, or any medical emergency, please visit your nearest hospital immediately.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">2. Telemedicine Services &Consent to Treat</h3>
        <p>Consultations are provided by licensed medical professionals. By booking a consultation, you explicitly consent to receive medical care via telehealth technologies (video, audio, and secure messaging). You understand that telemedicine has limitations compared to in-person physical examinations.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">3. User Responsibilities & Account Security</h3>
        <p>You must be at least 18 years old to create an account. You are strictly responsible for maintaining the confidentiality of your account credentials. You must not share your login details with anyone. Any activity occurring under your account is your responsibility.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">4. Prescriptions & Lab Tests</h3>
        <p>Our physicians may prescribe medications or order lab tests based on their clinical judgment. There is no guarantee that a consultation will result in a prescription. We do not prescribe controlled substances or any medications prohibited by local telemedicine regulations in your jurisdiction.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">5. Payments & Billing</h3>
        <p>All fees for consultations must be paid in advance. By providing a payment method, you authorize our third-party payment gateway (Cashfree) to charge the applicable fees. Please refer to our Refund Policy for details on cancellations.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">6. Limitation of Liability</h3>
        <p>To the fullest extent permitted by law, HealNari shall not be liable for any indirect, incidental, special, consequential, or punitive damages resulting from your use of or inability to use the services.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">7. Governing Law</h3>
        <p>These terms are governed by the laws of the jurisdiction in which the treating clinic is registered, without regard to its conflict of law principles.</p>
      </div>
    )
  },
  'privacy': {
    title: 'Privacy Policy',
    seoTitle: 'Privacy Policy | HealNari',
    seoDescription: 'Learn what account, appointment, health record, payment, and service information HealNari uses to provide its platform.',
    updated: 'December 21, 2026',
    content: (
      <div className="space-y-6 text-slate-700 leading-relaxed">
        <p>This notice describes information used by HealNari's website and patient, doctor, and administration services. Applicable privacy requirements and individual rights depend on where you live and which services you use.</p>

        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">1. Information used by the platform</h3>
        <p>Depending on the features you use, HealNari processes account and profile details, appointment and payment records, health information you submit, clinician-authored records, uploaded documents, and service settings such as notification preferences. Do not submit information that is not needed for your care or account.</p>

        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">2. How information is used</h3>
        <p>Information is used to authenticate accounts, support doctor discovery and appointments, provide consultations and clinical records, process payments and refunds, deliver notifications, and operate features you request. AI features may send the information needed for a request to the configured AI service provider; avoid entering unnecessary identifying or sensitive details in AI prompts.</p>

        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">3. Access and security controls</h3>
        <p>The platform uses authenticated accounts, server-side role and care-relationship checks in supported clinical workflows, audit records, and private storage with short-lived links for uploaded patient documents. These controls do not mean that every service is end-to-end encrypted. HealNari does not make a security certification claim on this page.</p>

        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">4. Service providers</h3>
        <p>Specialist providers may process information to operate infrastructure and authentication, payment checkout, email and push notifications, video connections, or AI features. Their processing is governed by the applicable service configuration and provider terms. Information shared with a provider should be limited to what is needed for the feature.</p>

        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">5. Records, retention, and requests</h3>
        <p>Clinical and financial records may be retained to support care, account operations, audits, and applicable requirements. If you need access to, correction of, or deletion of information, contact HealNari support with your account details and request; some records may require clinician or administrator review before action.</p>
      </div>
    )
  },
  'refund': {
    title: 'Refund & Cancellation Policy',
    seoTitle: 'Refund & Cancellation Policy | HealNari Telemedicine',
    seoDescription: 'Review the HealNari consultation cancellation, doctor no-show, and refund policies. Transparent, fair terms for patients and providers.',
    updated: 'August 18, 2026',
    content: (
      <div className="space-y-6 text-slate-700 leading-relaxed">
        <p>Patient reschedule and refund requests are handled through the platform's appointment and administration workflows. An appointment cancellation does not mean that a payment has already been refunded.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">1. Patient-Initiated Cancellations</h3>
        <ul className="list-disc pl-5 space-y-2">
          <li>Patients may request a reschedule at least <strong>8 hours before</strong> the scheduled appointment. The request must be confirmed in the patient dashboard.</li>
          <li>Paid cancellation requests are sent to an administrator for refund review. A refund is not complete until the admin review and payment processing finish.</li>
          <li><strong>No-shows are not refundable.</strong></li>
        </ul>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">2. Doctor No-Shows & Platform Cancellations</h3>
        <p>If a doctor does not attend, contact HealNari support so the appointment can be reviewed. Do not treat an appointment status change as confirmation of a refund; any paid refund must be reviewed and processed by an administrator.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">3. Technical Issues</h3>
        <p>If technical problems prevent a consultation, contact HealNari support with the appointment reference. Any paid cancellation or refund request follows the admin review workflow.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">4. Lab Tests & Prescriptions</h3>
        <p>Any separate lab, medication, or service charges should be reviewed with the provider and support team. This page does not make a refund promise for third-party charges.</p>
        
        <h3 className="text-xl font-bold text-slate-900 mt-8 border-b pb-2">5. Refund Processing Timelines</h3>
        <p>After approval, the refund is submitted for processing. Timing depends on the payment provider and financial institution; the platform does not promise an exact settlement date.</p>
      </div>
    )
  },
  'compliance': {
    title: 'Security Practices',
    seoTitle: 'Security Practices | HealNari',
    seoDescription: 'A summary of HealNari account, clinical-record, audit, and document-access controls.',
    updated: 'December 21, 2026',
    content: (
      <div className="space-y-8 text-slate-700 leading-relaxed">
        <p className="text-lg">HealNari uses technical and operational controls to protect accounts and healthcare workflows. This page describes selected product controls; it does not claim regulatory certification or replace the Privacy Policy.</p>
        <div className="grid gap-6 sm:grid-cols-2 mt-8">
          <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-3">
              <i className="fas fa-shield-virus text-emerald-600 text-xl"></i> Account authorization
            </h3>
            <p className="text-sm">The API authenticates requests and applies role and care-relationship checks in clinical record workflows. Access decisions are enforced server-side.</p>
          </div>

          <div className="bg-forest-50 border border-forest-100 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-3">
              <i className="fas fa-user-lock text-forest-600 text-xl"></i> Private document links
            </h3>
            <p className="text-sm">Uploaded patient documents are held in private storage. Authorized users receive a short-lived link after the API checks their access.</p>
          </div>

          <div className="bg-amber-50 border border-amber-100 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-3">
              <i className="fas fa-clipboard-list text-amber-600 text-xl"></i> Audit records
            </h3>
            <p className="text-sm">The platform records selected administrative and patient-record access events to support operational review.</p>
          </div>

          <div className="bg-forest-50 border border-forest-100 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-3">
              <i className="fas fa-video text-forest-600 text-xl"></i> Telemedicine connections
            </h3>
            <p className="text-sm">HealNari uses WebRTC signaling for video consultations. Connection availability and media security also depend on the configured connection providers and the user's network.</p>
          </div>
        </div>
      </div>
    )
  }
};

function LegalPage() {
  const { document: docParam } = useParams();
  const navigate = useNavigate();
  const policy = policies[docParam] || policies['privacy'];

  useEffect(() => {
    window.scrollTo(0, 0);

    const originalTitle = document.title;
    document.title = policy.seoTitle || `${policy.title} | HealNari`;

    const updateMeta = (selector, content, attr = 'content') => {
      let el = document.querySelector(selector);
      const original = el ? el.getAttribute(attr) : null;
      if (el) el.setAttribute(attr, content);
      return { el, original };
    };

    const canonicalUrl = `https://healnari.vercel.app/legal/${docParam}`;
    const prevDesc = updateMeta('meta[name="description"]', policy.seoDescription || policy.title);
    const prevCanonical = updateMeta('link[rel="canonical"]', canonicalUrl, 'href');

    // Structured Data for WebPage
    const schemaScript = document.createElement('script');
    schemaScript.type = 'application/ld+json';
    schemaScript.id = 'healnari-legal-schema';
    schemaScript.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebPage",
      "name": policy.title,
      "description": policy.seoDescription || policy.title,
      "url": canonicalUrl,
      "publisher": {
        "@type": "MedicalOrganization",
        "name": "HealNari",
        "url": "https://healnari.vercel.app"
      },
      "dateModified": policy.updated || "2026-08-18"
    });
    document.head.appendChild(schemaScript);

    return () => {
      document.title = originalTitle;
      if (prevDesc?.el && prevDesc?.original) prevDesc.el.setAttribute('content', prevDesc.original);
      if (prevCanonical?.el && prevCanonical?.original) prevCanonical.el.setAttribute('href', prevCanonical.original);
      const script = document.getElementById('healnari-legal-schema');
      if (script) document.head.removeChild(script);
    };
  }, [docParam, policy]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans">
      <Header onOpenAuth={() => navigate('/')} />

      <div className="bg-white border-b border-sand-200 px-5 md:px-8 py-3">
        <div className="max-w-4xl mx-auto flex items-center gap-2 text-xs text-slate-500 font-semibold">
          <Link to="/" className="hover:text-aubergine-600">Home</Link>
          <i className="fas fa-chevron-right text-[9px] text-slate-400"></i>
          <span>Legal &amp; Trust</span>
          <i className="fas fa-chevron-right text-[9px] text-slate-400"></i>
          <span className="text-aubergine-700 font-bold">{policy.title}</span>
        </div>
      </div>

      <div className="bg-aubergine-900 text-white py-12 px-5 sm:px-8">
        <div className="max-w-4xl mx-auto space-y-4">
          <h1 className="text-3xl md:text-5xl font-black font-display text-white">{policy.title}</h1>
          <p className="text-aubergine-200 text-sm">Last Updated: {policy.updated}</p>
        </div>
      </div>

      <main className="flex-grow bg-white py-12 px-5 sm:px-8">
        <div className="max-w-4xl mx-auto">
          {policy.content}
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default LegalPage;
