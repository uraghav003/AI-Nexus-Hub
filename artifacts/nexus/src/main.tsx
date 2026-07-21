import { createRoot } from 'react-dom/client';
import { setAuthTokenGetter } from '@workspace/api-client-react';

import App from './App';

import './index.css';

// Wire up session persistence: read sessionId from localStorage on every request
setAuthTokenGetter(() => localStorage.getItem('nexus_session_id'));

createRoot(document.getElementById('root')!).render(<App />);
