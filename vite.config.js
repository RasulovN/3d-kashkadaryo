import { attachPresence } from './server/presence.mjs';

// Onlayn haydovchilar serveri dev va preview serverlari bilan bitta portda ishlaydi.
const presence = {
  name: 'qarshi-presence',
  configureServer({ httpServer }) { if (httpServer) attachPresence(httpServer); },
  configurePreviewServer({ httpServer }) { attachPresence(httpServer); },
};
export default { plugins: [presence] };
