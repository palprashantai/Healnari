/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // ── Official HealNari Botanical Clinical Palette ───────────────────
        healnari: {
          primary:   '#244C40', // Deep Botanical Forest
          secondary: '#789985', // Clinical Sage
          bg:        '#F6F4EC', // Warm Alabaster
          surface:   '#FFFFFF', // Pure Surface
          accent:    '#D9A6A0', // Muted Dusty Blush
          text:      '#26352F', // Pine Charcoal
          muted:     '#58685F', // Muted Sage Grey (WCAG AA contrast)
          border:    '#E5E9E3', // Soft Linen Border
          dark:      '#162E27', // Deepest Forest
          // Legacy aliases remapped cleanly
          purple:    '#244C40',
          magenta:   '#D9A6A0',
          lilac:     '#789985',
          rose:      '#EBD0CC',
          softbg:    '#EBF1EE',
          navy:      '#26352F',
        },
        // ── Explicit New Botanical Scales ──────────────────────────────────
        forest: {
          50:  '#F2F6F4',
          100: '#E5EDE9',
          200: '#C8D9CE',
          300: '#9FBAA9',
          400: '#789985',
          500: '#3D6B5C',
          600: '#244C40', // Primary
          700: '#1D3E34',
          800: '#162E27',
          900: '#0F211C',
          950: '#091511',
        },
        sage: {
          50:  '#F4F7F5',
          100: '#E7EFE9',
          200: '#D0DFD5',
          300: '#ADC4B5',
          400: '#789985', // Secondary
          500: '#5E806C',
          600: '#496655',
          700: '#3A5244',
          800: '#2C3E33',
          900: '#1E2B23',
        },
        blush: {
          50:  '#FCF6F5',
          100: '#F8ECEA',
          200: '#EED4D0',
          300: '#E3B9B3',
          400: '#D9A6A0', // Accent
          500: '#C2827B',
          600: '#A3635C',
          700: '#824B45',
          800: '#643834',
          900: '#4A2825',
        },
        alabaster: {
          50:  '#FCFBF8',
          100: '#F6F4EC', // Background
          200: '#EDE9DC',
          300: '#DFD9C7',
          400: '#CBC2AB',
        },
        // ── Remapped Legacy Scales (seamless migration across 2,000+ refs) ─
        aubergine: {
          50:  '#F2F6F4',
          100: '#EBF1EE',
          200: '#C8D9CE',
          300: '#9FBAA9',
          400: '#789985', // Secondary Sage
          500: '#326052',
          600: '#244C40', // Primary Forest
          700: '#1B3B31', // Primary Hover / Deep Forest
          800: '#162E27', // Dark Forest
          900: '#142A23', // Sidebar Deep Forest
          950: '#0D1E18',
        },
        brand: {
          DEFAULT: '#244C40',
          magenta: '#C2827B',
          light:   '#EBF1EE',
          dark:    '#162E27',
          hover:   '#1B3B31',
          border:  '#C8D9CE',
          50:  '#F2F6F4',
          100: '#EBF1EE',
          200: '#C8D9CE',
          300: '#9FBAA9',
          400: '#789985',
          500: '#326052',
          600: '#244C40',
          700: '#1B3B31',
          800: '#162E27',
          900: '#142A23',
        },
        magenta: {
          50:  '#FCF6F5',
          100: '#F8ECEA',
          200: '#EED4D0',
          300: '#E3B9B3',
          400: '#D9A6A0', // Muted Dusty Blush Accent
          500: '#C2827B',
          600: '#A3635C',
          700: '#824B45',
          800: '#643834',
          900: '#4A2825',
        },
        surface: {
          page:   '#F6F4EC',
          card:   '#FFFFFF',
          border: '#E5E9E3',
          muted:  '#F0EFE9',
        },
        ink: {
          DEFAULT: '#26352F',
          muted:   '#58685F',
          subtle:  '#718078',
        },
        // ── Semantic Status Colors (accessible clinical contrast) ──────────
        status: {
          success: '#2E7D5B',
          'success-bg': '#EDF6F2',
          warning: '#B57B27',
          'warning-bg': '#FBF5EA',
          danger:  '#B94A48',
          'danger-bg':  '#FBF0F0',
          info:    '#244C40',
          'info-bg':    '#EBF1EE',
        },
        // ── Neutral Slate Adjustments ──────────────────────────────────────
        slate: {
          150: '#ECEEEB',
          450: '#7D8B84',
          550: '#5F6E67',
          650: '#45544D',
          850: '#1E2A25',
        },
      },
      fontFamily: {
        serif:   ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        heading: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        sans:    ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono:    ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        '2.5xl': '1.625rem',
        '3.5xl': '2.0rem',
        '4.5xl': '2.5rem',
      },
      fontWeight: {
        normal: '400',
        medium: '500',
        semibold: '600',
        bold: '700',
        extrabold: '800',
        black: '800', // Soften overly heavy 900 weights for refined SaaS polish
      },
      borderRadius: {
        '2xl': '0.875rem',
        '3xl': '1.25rem',
        '4xl': '1.75rem',
      },
      boxShadow: {
        'soft':       '0 1px 2px rgba(38, 53, 47, 0.04), 0 4px 16px rgba(38, 53, 47, 0.04)',
        'card':       '0 1px 3px rgba(38, 53, 47, 0.04), 0 2px 8px rgba(38, 53, 47, 0.03)',
        'card-hover': '0 8px 24px rgba(36, 76, 64, 0.08), 0 2px 6px rgba(38, 53, 47, 0.04)',
        'brand-glow': '0 4px 18px rgba(36, 76, 64, 0.16)',
        'magenta-glow': '0 4px 18px rgba(217, 166, 160, 0.28)',
      },
      animation: {
        'fade-in':        'pageFadeIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-up':       'slideUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-in-right': 'slideInRight 0.45s cubic-bezier(0.16, 1, 0.3, 1) both',
        'pulse-subtle':   'pulseSubtle 2.5s infinite ease-in-out',
        'float':          'float 4s ease-in-out infinite',
      },
      keyframes: {
        pageFadeIn: {
          '0%':   { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideUp: {
          '0%':   { transform: 'translateY(16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideInRight: {
          '0%':   { transform: 'translateX(24px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        pulseSubtle: {
          '0%, 100%': { transform: 'scale(1)', opacity: '1' },
          '50%':      { transform: 'scale(1.02)', opacity: '0.92' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%':      { transform: 'translateY(-8px)' },
        },
      },
    },
  },
  plugins: [],
}
