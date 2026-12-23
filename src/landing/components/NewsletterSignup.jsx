import React, { useState } from 'react';
import { markLeadCaptured } from '../../tools/leadCapture.js';
import { apiFetch } from '../../lib/apiClient.js';

function NewsletterSignup() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/leads/newsletter', {
        method: 'POST',
        skipAuth: true,
        body: {
          email: email.trim().toLowerCase(),
          source: 'footer_newsletter',
          leadMagnet: 'Weekly Women Health Newsletter',
        },
      });
      setSubmitted(true);
      markLeadCaptured();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const benefits = [
    { icon: 'fa-flask', text: 'Weekly clinical insights on PCOS, hair, & hormones' },
    { icon: 'fa-heart-pulse', text: 'Personalized cycle & nutrition tips from our doctors' },
    { icon: 'fa-tag', text: 'Exclusive early access to new programs & offers' },
  ];

  return (
    <section className="max-w-6xl mx-auto px-5 md:px-8 py-10">
      <div className="relative overflow-hidden rounded-3xl bg-[#244C40] p-6 sm:p-8 md:p-14 text-white shadow-xl border border-[#1B3B31]">
        <div className="relative z-10 grid md:grid-cols-2 gap-10 items-center">
          {/* Left: Copy */}
          <div className="space-y-5">
            <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 text-[#F6F4EC] text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wider">
              <i className="fas fa-envelope-open-text text-[#D9A6A0]"></i> Free Health Newsletter
            </span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold leading-tight font-display text-white">
              Get expert women's health insights — delivered weekly
            </h2>
            <p className="text-[#DCE7E1] text-sm leading-relaxed">
              Receive evidence-informed women's health guidance written by our clinical specialists. No spam, ever.
            </p>
            <ul className="space-y-3">
              {benefits.map((b, i) => (
                <li key={i} className="flex items-center gap-3 text-sm font-medium text-[#F6F4EC]">
                  <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0">
                    <i className={`fas ${b.icon} text-[#D9A6A0] text-xs`}></i>
                  </div>
                  {b.text}
                </li>
              ))}
            </ul>
          </div>

          {/* Right: Form */}
          <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-6 space-y-4">
            {!submitted ? (
              <>
                <h3 className="font-bold text-lg text-white font-display">Subscribe for free</h3>
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setError(''); }}
                      placeholder="Enter your email address"
                      className="w-full bg-white/15 border border-white/20 text-white placeholder-white/60 rounded-xl px-4 py-3 text-base sm:text-sm focus:ring-2 focus:ring-[#D9A6A0] focus:outline-none"
                    />
                    {error && <p className="text-[#D9A6A0] text-xs font-semibold mt-1">{error}</p>}
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-white text-[#244C40] hover:bg-[#F6F4EC] disabled:opacity-60 font-semibold py-3 rounded-xl transition-all text-sm flex items-center justify-center gap-2"
                  >
                    <i className={`fas ${submitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-[#244C40]`}></i> {submitting ? 'Subscribing…' : "Subscribe — It's Free"}
                  </button>
                </form>
                <p className="text-[10px] text-white/60 font-medium text-center">
                  Unsubscribe anytime. We respect your privacy.
                </p>
              </>
            ) : (
              <div className="text-center py-6 space-y-3 animate-fade-in">
                <div className="w-14 h-14 bg-emerald-400/20 text-emerald-300 rounded-full flex items-center justify-center text-2xl mx-auto">
                  <i className="fas fa-circle-check"></i>
                </div>
                <h3 className="font-extrabold text-white text-lg font-display">You're subscribed!</h3>
                <p className="text-aubergine-100 text-sm font-semibold">
                  Welcome to the HealNari community — you'll hear from us with health tips and updates.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default NewsletterSignup;
