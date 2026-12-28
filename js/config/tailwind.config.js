/**
 * Tailwind CSS CDN configuration shared by Admin and SPV portals.
 */
if (window.tailwind) {
  window.tailwind.config = {
    theme: {
      extend: {
        fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
        colors: { corporate: '#B91C1C' }
      }
    }
  };
}
