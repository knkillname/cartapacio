import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { initializeRendererI18n } from './i18n';
import './styles.css';
import './styles/layout.css';
import './styles/search.css';
import './styles/theme.css';
import './styles/resources.css';
import './styles/trash.css';
import './styles/journal.css';
import './styles/properties.css';
import './styles/capabilities.css';

async function bootstrap(): Promise<void> {
  await initializeRendererI18n();
  createApp(App).use(createPinia()).mount('#app');
}

void bootstrap();
