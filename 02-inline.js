// FIREBASE CONFIG: replace these values with your Firebase Web App config.
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDYINoPqj6cZkw6QPBl9gWtbQzWHPSMvC4",
  authDomain: "towerdefencezombie-7d54c.firebaseapp.com",
  databaseURL: "https://towerdefencezombie-7d54c-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "towerdefencezombie-7d54c",
  storageBucket: "towerdefencezombie-7d54c.firebasestorage.app",
  messagingSenderId: "482375915571",
  appId: "1:482375915571:web:6456f692ec0d5f74d1eb46",
  measurementId: "G-YKCVVMCJ3V"
};
if (typeof firebase !== 'undefined' && firebase.apps && !firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);

