import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { initializeRendererI18n } from './i18n';
import 'katex/dist/katex.min.css';
import './styles.css';
import './styles/layout.css';
import './styles/search.css';
import './styles/theme.css';
import './styles/resources.css';
import './styles/trash.css';
import './styles/journal.css';
import './styles/properties.css';
import './styles/capabilities.css';
import './styles/github-markdown.css';
import './styles/math.css';
import './styles/mermaid.css';
import './styles/editor.css';
import './styles/settings.css';
import './styles/location.css';
import './styles/productivity.css';

async function bootstrap(): Promise<void> {
  await initializeRendererI18n();
  createApp(App).use(createPinia()).mount('#app');
}

void bootstrap();
