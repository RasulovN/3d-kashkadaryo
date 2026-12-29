// Bitta HTML, ikkita sahifa: "/" xarita, "/livedrive" haydash. Vite va boshqa SPA serverlar
// noma'lum yo'lga index.html qaytaradi, shuning uchun alohida sozlama kerak emas.
if (document.documentElement.classList.contains('drive')) import('./drive/main.js');
else import('./main.js');
