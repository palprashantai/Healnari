import React, { useState } from 'react';

function Testimonials({ reviews: customReviews }) {
  const [activeIndex, setActiveIndex] = useState(0);

  const rawList = Array.isArray(customReviews) ? customReviews : [];
  const reviews = rawList
    .map((r, i) => ({
      quote: r.quote || '',
      author: r.author || r.name || 'Verified Patient',
      age: r.age || null,
      stars: Number(r.stars) || 5,
      role: r.role || r.specialty || 'Consultation Experience',
      image: r.image || `/generated/patient${(i % 3) + 1}.webp`,
      tags: Array.isArray(r.tags) ? r.tags : r.tags ? [r.tags] : [],
    }))
    .filter((r) => r.quote);

  const currentReview = reviews[activeIndex] || reviews[0];

  const handleNext = () => {
    setActiveIndex((prev) => (prev === reviews.length - 1 ? 0 : prev + 1));
  };

  const handlePrev = () => {
    setActiveIndex((prev) => (prev === 0 ? reviews.length - 1 : prev - 1));
  };

  if (reviews.length === 0) {
    return (
      <section className="max-w-6xl mx-auto px-5 md:px-8 py-12 md:py-16">
        <div className="bg-white rounded-3xl border border-[#E5E9E3] p-6 sm:p-10 text-center space-y-6">
          <span className="text-[11px] font-bold text-[#244C40] uppercase tracking-widest bg-[#E5E9E3] px-3 py-1 rounded-full inline-block">
            Built for Women’s Clinical Trust
          </span>
          <h2 className="text-2xl md:text-3xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans'] max-w-2xl mx-auto">
            Thoughtful clinical care designed around privacy and medical verification
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left pt-2">
            {[
              {
                icon: 'fa-user-check',
                title: 'Council-Verified Clinicians',
                desc: 'Medical council registration numbers and practicing credentials are manually reviewed before listing.',
              },
              {
                icon: 'fa-shield-halved',
                title: 'Discreet & Private Care',
                desc: 'Sensitive clinical details stay inside your encrypted consultation record — not exposed in notification previews.',
              },
              {
                icon: 'fa-file-medical',
                title: 'Clinician-Authored Records',
                desc: 'Every prescription and wellness care plan is reviewed, signed, and issued directly by your doctor.',
              },
            ].map((item) => (
              <div key={item.title} className="bg-[#F6F4EC] rounded-2xl border border-[#E5E9E3] p-5 space-y-2">
                <div className="w-9 h-9 rounded-xl bg-white border border-[#E5E9E3] text-[#244C40] flex items-center justify-center">
                  <i className={`fas ${item.icon} text-sm`}></i>
                </div>
                <h3 className="font-bold text-sm text-[#26352F]">{item.title}</h3>
                <p className="text-xs text-[#58685F] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto px-5 md:px-8 py-16 md:py-20">
      <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
        <span className="text-xs font-bold text-[#244C40] uppercase tracking-widest bg-[#E5E9E3] px-3 py-1 rounded-full">
          Patient Feedback
        </span>
        <h2 className="text-3xl md:text-4xl font-bold text-[#26352F] leading-tight font-display">
          Experiences shared by HealNari patients
        </h2>
      </div>

      <div className="relative max-w-3xl mx-auto">
        <div className="rounded-3xl p-5 sm:p-8 md:p-12 border border-[#E5E9E3] bg-white shadow-sm relative overflow-hidden">
          <div className="relative z-10 space-y-6 flex flex-col md:flex-row gap-6 items-center">
            <div className="relative w-20 h-20 md:w-24 md:h-24 rounded-full flex-shrink-0 overflow-hidden border-4 border-[#F6F4EC] bg-slate-100">
              <img
                src={currentReview.image}
                alt={currentReview.author}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-4 text-center md:text-left flex-grow">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E5E9E3] pb-3">
                <div className="flex justify-center md:justify-start gap-1 text-amber-400 text-sm">
                  {[...Array(currentReview.stars)].map((_, i) => (
                    <i key={i} className="fas fa-star"></i>
                  ))}
                </div>
                {currentReview.tags.length > 0 && (
                  <div className="flex flex-wrap justify-center md:justify-end gap-1.5">
                    {currentReview.tags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="bg-[#F6F4EC] border border-[#E5E9E3] text-[#244C40] text-[10px] font-bold px-2 py-0.5 rounded-md"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-[#26352F] text-base md:text-lg font-medium leading-relaxed italic">
                “{currentReview.quote}”
              </p>
              <div>
                <h4 className="font-bold text-[#26352F] text-base">
                  {currentReview.author}
                  {currentReview.age ? <span className="text-[#58685F] font-normal">, {currentReview.age}</span> : null}
                </h4>
                <p className="text-[#244C40] text-xs font-bold uppercase tracking-wider mt-0.5">
                  {currentReview.role}
                </p>
              </div>
            </div>
          </div>

          {reviews.length > 1 && (
            <div className="flex justify-center items-center gap-3 mt-6">
              <button
                onClick={handlePrev}
                className="w-9 h-9 rounded-full border border-[#E5E9E3] flex items-center justify-center text-[#58685F] hover:text-[#244C40]"
                aria-label="Previous review"
              >
                <i className="fas fa-arrow-left text-sm"></i>
              </button>
              <button
                onClick={handleNext}
                className="w-9 h-9 rounded-full border border-[#E5E9E3] flex items-center justify-center text-[#58685F] hover:text-[#244C40]"
                aria-label="Next review"
              >
                <i className="fas fa-arrow-right text-sm"></i>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default Testimonials;
