import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import Tilt3D from '../../components/Tilt3D.jsx';
import Reveal from '../../components/Reveal.jsx';
import { trackEvent, AnalyticsEvents } from '../../lib/analytics.js';

function Conditions() {
  const scrollRef = useRef(null);

  const specialties = [
    {
      name: "PCOS & Hormonal Health",
      desc: "Root-cause care for irregular cycles, stubborn weight, hirsutism, insulin resistance & hormonal acne.",
      icon: "fa-venus-double",
      color: "text-blush-600 bg-blush-50 border-blush-100",
      badge: "PCOS Specialist",
      href: "/conditions/pcos-treatment-online",
      actionTag: "PCOS Specialist",
      symptoms: ["Irregular Cycles", "Insulin Resistance", "Facial Hair", "AMH / Cysts"]
    },
    {
      name: "Gynaecology & Reproductive Health",
      desc: "Irregular cycles, painful periods (dysmenorrhea), heavy bleeding, pelvic care & comprehensive fertility.",
      icon: "fa-venus",
      color: "text-rose-600 bg-rose-50 border-rose-100",
      badge: "Gynaecologist",
      href: "/conditions/gynecology-womens-health",
      actionTag: "Gynaecologist",
      symptoms: ["Irregular Periods", "Period Pain", "Heavy Bleeding", "PCOS"]
    },
    {
      name: "Endocrinology & Thyroid",
      desc: "Hypo/hyperthyroidism, Hashimoto's, insulin resistance, adrenal health & metabolic balance.",
      icon: "fa-dna",
      color: "text-forest-600 bg-forest-50 border-forest-100",
      badge: "Endocrinologist",
      href: "/conditions/thyroid-consultation",
      actionTag: "Endocrinology",
      symptoms: ["Thyroid Issues", "Weight Changes", "Hormones", "Metabolism"]
    },
    {
      name: "Dermatology & Skin Care",
      desc: "Hormonal acne, adult breakouts, eczema, melasma, hyperpigmentation & barrier repair.",
      icon: "fa-wand-magic-sparkles",
      color: "text-amber-600 bg-amber-50 border-amber-100",
      badge: "Dermatologist",
      href: "/conditions/hormonal-dermatology-acne",
      actionTag: "Dermatology",
      symptoms: ["Acne & Pimples", "Skin Redness", "Dark Spots", "Barrier Repair"]
    },
    {
      name: "Hair & Scalp / Trichology",
      desc: "Androgenic alopecia, sudden shedding (telogen effluvium), scalp health & follicle revival.",
      icon: "fa-spa",
      color: "text-emerald-600 bg-emerald-50 border-emerald-100",
      badge: "Trichologist",
      href: "/conditions/hair-loss-trichology",
      actionTag: "Trichologist",
      symptoms: ["Hair Fall", "Hair Thinning", "Scalp Itch", "Dandruff"]
    },
    {
      name: "Clinical Nutrition & Dietetics",
      desc: "Personalized anti-inflammatory meal plans, metabolic nutrition, gut health & lifestyle diets.",
      icon: "fa-seedling",
      color: "text-sage-600 bg-sage-50 border-sage-100",
      badge: "Clinical Dietitian",
      href: "/conditions/clinical-nutrition-dietetics",
      actionTag: "Nutritionist",
      symptoms: ["Weight Management", "Gut & Bloating", "Diet Protocol", "Stamina"]
    },
    {
      name: "Hormonal Weight Management",
      desc: "Targeted metabolic strategies for thyroid resistance, leptin sensitivity, cortisol & sluggish metabolism.",
      icon: "fa-weight-scale",
      color: "text-amber-600 bg-amber-50 border-amber-100",
      badge: "Metabolic Specialist",
      href: "/conditions/hormonal-weight-loss",
      actionTag: "Metabolic Health",
      symptoms: ["Stubborn Fat", "Metabolism", "Cortisol / Stress", "Post-Meal Crash"]
    },
    {
      name: "Fertility & Preconception",
      desc: "Ovulation tracking, egg quality guidance, fertility prep & comprehensive preconception care.",
      icon: "fa-baby-carriage",
      color: "text-forest-600 bg-forest-50 border-forest-100",
      badge: "Fertility Specialist",
      href: "/conditions/fertility-preconception-care",
      actionTag: "Fertility Specialist",
      symptoms: ["Conception Timing", "Ovulation", "Cycle Tracking", "Pre-Pregnancy"]
    },
    {
      name: "General Medicine & Primary Care",
      desc: "Fever, acute infections, blood pressure, fatigue, routine health checks & preventative medicine.",
      icon: "fa-user-doctor",
      color: "text-forest-600 bg-forest-50 border-forest-100",
      badge: "General Physician",
      href: "/conditions/general-medicine-primary-care",
      actionTag: "General Medicine",
      symptoms: ["Fever & Flu", "Low Energy", "Headache", "Health Check"]
    },
    {
      name: "Mindful Movement & Yoga",
      desc: "Somatic stress release, pelvic floor conditioning, restorative breathwork & therapeutic movement.",
      icon: "fa-person-praying",
      color: "text-forest-600 bg-forest-50 border-forest-100",
      badge: "Movement Coach",
      href: "/conditions/yoga-movement-therapy",
      actionTag: "Yoga & Movement",
      symptoms: ["High Stress", "Poor Sleep", "Pelvic Floor", "Stiffness"]
    }
  ];

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    let intervalId;
    let isPaused = false;

    const slide = () => {
      if (isPaused || window.innerWidth >= 640) return;
      
      const maxScroll = container.scrollWidth - container.clientWidth;
      if (container.scrollLeft >= maxScroll - 10) {
        container.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        const firstChild = container.firstElementChild;
        const scrollAmount = firstChild ? firstChild.clientWidth + 20 : 300;
        container.scrollBy({ left: scrollAmount, behavior: 'smooth' });
      }
    };

    const startInterval = () => {
      clearInterval(intervalId);
      intervalId = setInterval(slide, 3200);
    };

    const handleTouchStart = () => {
      isPaused = true;
    };

    const handleTouchEnd = () => {
      setTimeout(() => {
        isPaused = false;
      }, 1500);
    };

    const handleMouseEnter = () => {
      isPaused = true;
    };

    const handleMouseLeave = () => {
      isPaused = false;
    };

    startInterval();

    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });
    container.addEventListener('mouseenter', handleMouseEnter);
    container.addEventListener('mouseleave', handleMouseLeave);

    const handleResize = () => {
      if (window.innerWidth >= 640) {
        clearInterval(intervalId);
      } else {
        startInterval();
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('mouseenter', handleMouseEnter);
      container.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  return (
    <section id="conditions" className="max-w-7xl mx-auto py-16 md:py-24 scroll-mt-20 overflow-hidden">
      {/* Title Header */}
      <Reveal className="text-center max-w-3xl mx-auto mb-12 space-y-3 px-5 md:px-8">
        <span className="text-xs font-bold text-aubergine-700 uppercase tracking-wider bg-aubergine-50 px-3.5 py-1.5 rounded-full border border-aubergine-100">
          From Symptoms to Doctors
        </span>
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight font-display">
          Specialist Care For Your Specific Symptoms
        </h2>
        <p className="text-slate-600 text-sm md:text-base font-normal leading-relaxed">
          You don't need to know medical specialties before starting. See which doctors handle your concerns across General Medicine, Dermatology, Endocrinology, Gynaecology, Nutrition, and Lifestyle Health.
        </p>
      </Reveal>

      {/* Responsive Grid / Horizontal Scroll */}
      <div 
        ref={scrollRef}
        className="flex sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5 overflow-x-auto snap-x snap-mandatory pb-6 px-5 md:px-8 sm:overflow-visible hide-scrollbar"
      >
        {specialties.map((spec, idx) => (
          <Reveal key={idx} delay={(idx % 4) * 60} className="w-[85vw] max-w-[18rem] sm:w-auto sm:max-w-none flex-shrink-0 snap-start sm:flex-shrink-1">
            <Tilt3D max={4}>
              <Link
                to={spec.href}
                onClick={() => {
                  trackEvent(AnalyticsEvents.SPECIALTY_CLICKED, {
                    specialty: spec.name,
                    badge: spec.badge,
                    href: spec.href
                  });
                }}
                className="group rounded-3xl p-6 border border-sand-200 shadow-sm flex flex-col justify-between h-full transition-all duration-300 hover:shadow-xl hover:border-aubergine-300 hover:-translate-y-1 bg-white block text-left"
              >
                <div>
                  {/* Top Bar with Icon & Badge */}
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg border flex-shrink-0 transition-transform duration-300 group-hover:scale-110 ${spec.color}`}>
                      <i className={`fas ${spec.icon}`}></i>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-50 text-slate-600 border border-slate-200/80 px-2.5 py-1 rounded-full">
                      {spec.badge}
                    </span>
                  </div>

                  <h3 className="font-bold text-slate-800 text-base sm:text-lg group-hover:text-aubergine-700 transition-colors leading-snug m-0 mb-1.5 font-display">
                    {spec.name}
                  </h3>
                  
                  <p className="text-xs text-slate-500 leading-relaxed font-normal mb-3">
                    {spec.desc}
                  </p>

                  {/* Common Symptoms Handled Badge List */}
                  {spec.symptoms && (
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1">
                      {spec.symptoms.map((sym, sIdx) => (
                        <span 
                          key={sIdx}
                          className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-forest-50/70 text-forest-900 border border-forest-200/60"
                        >
                          {sym}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-aubergine-600 group-hover:text-aubergine-800">
                  <span>Explore Care Protocol</span>
                  <i className="fas fa-arrow-right text-[10px] group-hover:translate-x-1 transition-transform"></i>
                </div>
              </Link>
            </Tilt3D>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export default Conditions;
