import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './styles.css';
import './styles/layout.css';
import './styles/search.css';

createApp(App).use(createPinia()).mount('#app');
