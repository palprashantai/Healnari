import React, { useState, useEffect } from 'react';
import { markLeadCaptured, hasLeadCaptured } from '../../tools/leadCapture.js';
import { apiFetch } from '../../lib/apiClient.js';

function ExitIntentModal() {
  const [isVisible, setIsVisible] = useState(false);
  const [hasTriggered, setHasTriggered] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    const previouslyTriggered = sessionStorage.getItem('exit_intent_shown');
    if (previouslyTriggered || hasLeadCaptured()) {
      setHasTriggered(true);
      return;
    }

    const handleMouseLeave = (e) => {
      if (e.clientY <= 0 && !hasTriggered && !hasLeadCaptured()) {
        setIsVisible(true);
        setHasTriggered(true);
        sessionStorage.setItem('exit_intent_shown', 'true');
        if (window.dataLayer) {
          window.dataLayer.push({ event: 'exit_intent_modal_shown' });
        }
      }
    };

    document.addEventListener('mouseleave', handleMouseLeave);
    return () => document.removeEventListener('mouseleave', handleMouseLeave);
  }, [hasTriggered]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      setError('Please enter a valid email address.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      await apiFetch('/leads/newsletter', {
        method: 'POST',
        skipAuth: true,
        body: {
          email: cleanEmail,
          source: 'exit_intent_guide',
          leadMagnet: 'Free PCOS Diet Protocol',
          concern: 'PCOS & Lifestyle Guidance',
        },
      });
      setIsSuccess(true);
      markLeadCaptured();
      if (window.dataLayer) {
        window.dataLayer.push({ event: 'lead_captured_exit_intent' });
      }
      setTimeout(() => setIsVisible(false), 3000);
    } catch (err) {
      setError(err?.message || 'Unable to save request right now. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isVisible) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-intent-title"
    >
      <div
        className="absolute inset-0 bg-[#162E27]/60 backdrop-blur-sm overlay-enter"
        onClick={() => setIsVisible(false)}
      ></div>

      <div className="bg-white border border-[#E5E9E3] rounded-3xl shadow-2xl w-full max-w-lg relative z-10 overflow-hidden modal-enter flex flex-col md:flex-row">
        {/* Left Side - Calm Clinical Panel */}
        <div className="w-full md:w-2/5 bg-[#244C40] p-6 flex flex-col items-center justify-center text-center relative overflow-hidden">
          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-4">
            <i className="fas fa-book-medical text-white text-2xl"></i>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#D9A6A0] mb-1">
            Clinical Guide
          </span>
          <h3 className="text-xl font-display font-bold text-white leading-tight">
            Free PCOS Diet Protocol
          </h3>
        </div>

        {/* Right Side - Content */}
        <div className="w-full md:w-3/5 p-6 md:p-8 relative bg-[#FFFFFF]">
          <button
            onClick={() => setIsVisible(false)}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-[#F6F4EC] text-[#58685F] hover:bg-[#E5E9E3] hover:text-[#26352F] transition-colors"
          >
            <i className="fas fa-times"></i>
          </button>

          {!isSuccess ? (
            <>
              <h2 id="exit-intent-title" className="text-xl font-bold text-[#26352F] mb-2 font-display">
                Wait — take our PCOS guide with you.
              </h2>
              <p className="text-sm text-[#58685F] mb-5 leading-relaxed">
                Get our doctor-reviewed overview: <em>How Diet &amp; Lifestyle Help with PCOS</em> delivered straight to your inbox.
              </p>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <input
                    type="email"
                    placeholder="Enter your email address"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError('');
                    }}
                    className="w-full bg-[#FCFBF8] border border-[#E5E9E3] text-[#26352F] rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#244C40] focus:ring-2 focus:ring-[#244C40]/15 transition-all"
                    required
                  />
                  {error && <p className="text-[#9E3A38] text-xs font-semibold mt-1">{error}</p>}
                </div>
                <div className="flex items-start gap-2 mt-2">
                  <input type="checkbox" id="consent" required className="mt-1 accent-[#244C40]" />
                  <label htmlFor="consent" className="text-[11px] text-[#58685F] leading-tight">
                    I agree to receive educational content from HealNari. This guide is educational and not a substitute for personal medical care.
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition-all flex justify-center items-center gap-2 text-sm"
                >
                  {isSubmitting ? (
                    <><i className="fas fa-spinner fa-spin"></i> Sending...</>
                  ) : (
                    <>Send me the Guide <i className="fas fa-arrow-right text-xs"></i></>
                  )}
                </button>
              </form>
              <p className="text-[10px] text-[#58685F] text-center mt-4">Unsubscribe anytime. Respecting your privacy.</p>
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-6">
              <div className="w-16 h-16 bg-[#EBF1EE] text-[#244C40] rounded-full flex items-center justify-center text-2xl mb-4">
                <i className="fas fa-check"></i>
              </div>
              <h2 className="text-xl font-bold text-[#26352F] mb-2">Guide Sent!</h2>
              <p className="text-sm text-[#58685F]">Check your inbox in a few minutes.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ExitIntentModal;
