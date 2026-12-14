import { registerRootComponent } from 'expo';
import App from './App';
// Defines the OS background-sync task; it must be imported at startup, before any component mounts.
import './src/sync/backgroundSync';

registerRootComponent(App);
