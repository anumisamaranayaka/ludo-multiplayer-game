import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyDupk4qSCC-t4zD6e-TARwenql8Cxv1sa4",
  authDomain: "ludo-multiplayer-game-a48b4.firebaseapp.com",
  databaseURL: "https://ludo-multiplayer-game-a48b4-default-rtdb.firebaseio.com",
  projectId: "ludo-multiplayer-game-a48b4",
  storageBucket: "ludo-multiplayer-game-a48b4.firebasestorage.app",
  messagingSenderId: "1059978168280",
  appId: "1:1059978168280:web:4eba28e26081a47c6dd4ad"
};

const app = initializeApp(firebaseConfig);
export const database = getDatabase(app);