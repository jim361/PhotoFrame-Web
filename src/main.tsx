import { createRoot } from 'react-dom/client';
import './base.css';
import App from './App';
import './inspector.css';
import './web.css';
import { initLogos } from './frame-ui/LocalLogoLibrary';

const root = createRoot(document.getElementById('root')!);
let revision = 0;
const render = () => root.render(<App logoRevision={++revision} />);
void initLogos(render).then(render);
