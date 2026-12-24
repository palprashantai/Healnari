import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const isProd = mode === 'production' || command === 'build';

  if (command === 'build') {
    const env = loadEnv(mode, process.cwd(), '');
    if (!env.VITE_API_URL) {
      throw new Error(
        'VITE_API_URL is not set. A production build needs it pointed at the deployed backend ' +
        '(e.g. VITE_API_URL=https://healnari.onrender.com/api) ' +
        '— otherwise every API call in the ' +
        'deployed app 404s silently. See vite.config.js / AUDIT_REPORT.md OPS-5.'
      );
    }
  }

  // Plugin: defer Vite-injected CSS so inline pre-render shell paints instantly
  const deferCss = () => ({
    name: 'defer-css',
    transformIndexHtml(html) {
      return html.replace(
        /<link rel="stylesheet" crossorigin href="\/assets\/[^"]+\.css">/g,
        (match) => {
          const href = match.match(/href="([^"]+)"/)[1];
          return `<link rel="preload" as="style" href="${href}" onload="this.rel='stylesheet'">
    <noscript><link rel="stylesheet" href="${href}"></noscript>`;
        }
      );
    }
  });

  return {
    plugins: [
      react(),
      deferCss(),
      VitePWA({
        registerType: 'prompt',
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.js',
        injectManifest: {},
        devOptions: {
          enabled: true,
          type: 'module',
        },
        includeAssets: [
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-192x192.png',
          'pwa-maskable-512x512.png',
          'apple-touch-icon.png',
          'brand/logo-icon.png',
          'brand/logo-full.png',
          'brand/healnari-logo-v2.png',
          'brand/healnari-icon-v2.png'
        ],
        manifest: {
          id: '/?source=pwa',
          name: 'HealNari | Women\'s Health',
          short_name: 'HealNari',
          description: 'Root-cause, doctor-led care for PCOS, hormonal imbalance, and women\'s health.',
          theme_color: '#244C40',
          background_color: '#F6F4EC',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          lang: 'en-US',
          dir: 'ltr',
          orientation: 'portrait',
          categories: ['medical', 'health', 'lifestyle'],
          shortcuts: [
            {
              name: 'Log Health & Period',
              short_name: 'Track',
              description: 'Log daily symptoms, cycle, and mood',
              url: '/patient-dashboard/tracking',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }]
            },
            {
              name: 'Book Consultation',
              short_name: 'Consult',
              description: 'Book a video or clinic consultation with a specialist',
              url: '/patient-dashboard/find-doctor',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }]
            },
            {
              name: 'Doctor Queue & Telemed',
              short_name: 'Doctor Queue',
              description: 'Open patient appointments & teleconsultation room',
              url: '/doctor-dashboard/appointments',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }]
            },
            {
              name: 'Prescriptions & Vault',
              short_name: 'Rx Vault',
              description: 'Access digital prescriptions & lab records',
              url: '/patient-dashboard/records',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }]
            }
          ],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: '/pwa-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable'
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable'
            }
          ]
        }
      })
    ],
    server: {
      port: 3000,
      open: true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
        '/sitemap.xml': {
          target: 'http://127.0.0.1:5000',
          rewrite: () => '/api/public/sitemap.xml',
        },
        '/socket.io': {
          target: 'http://127.0.0.1:5000',
          ws: true,
          changeOrigin: true,
        }
      }
    },
    build: {
      cssCodeSplit: true,
      minify: 'terser',
      terserOptions: {
        compress: {
          drop_console: isProd,
          drop_debugger: isProd,
          pure_funcs: isProd ? ['console.log', 'console.debug', 'console.info', 'console.warn'] : [],
        },
        mangle: true,
        format: {
          comments: false,
        },
      },
      sourcemap: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('react-router') || id.includes('/react-dom/') || id.includes('/react/')) {
              return 'vendor';
            }
            if (id.includes('@tanstack/react-query')) return 'query';
            if (id.includes('lucide-react')) return 'icons';
            if (id.includes('d3-') || id.includes('victory-vendor') || id.includes('@reduxjs/toolkit') || id.includes('immer')) {
              return 'charts-vendor';
            }
            if (id.includes('recharts')) return 'charts';
            if (id.includes('react-hook-form') || id.includes('@hookform/resolvers') || id.includes('/zod/')) {
              return 'forms';
            }
            if (id.includes('socket.io-client') || id.includes('engine.io-client')) {
              return 'socket';
            }
            if (id.includes('@vercel/analytics') || id.includes('@vercel/speed-insights')) {
              return 'analytics';
            }
            if (id.includes('date-fns') || id.includes('date-fns-tz')) {
              return 'date-utils';
            }
            return undefined;
          },
          chunkFileNames: (chunkInfo) => {
            const facadeModuleId = chunkInfo.facadeModuleId ? chunkInfo.facadeModuleId.split('/').pop() : 'chunk';
            return 'assets/' + facadeModuleId.replace(/\.[jt]sx?$/, '') + '-[hash].js';
          },
        },
      },
    }
  };
});
