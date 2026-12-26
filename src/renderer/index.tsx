// first: routes axios/fetch through Rust before any module uses them
import '../tauri/http';
import { createRoot } from 'react-dom/client';
import { getLanguage } from '../modules/i18n';
import App from './App';

// a screen reader reads with the voice of this language
document.documentElement.lang = getLanguage();

createRoot(document.getElementById('root')!).render(<App />);
