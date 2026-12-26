import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getDatabase, ref, get, set, push, update, remove, onValue, runTransaction, query, orderByKey, orderByChild, equalTo, limitToLast } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

export const app = initializeApp({
  apiKey: "AIzaSyD59KsB6b516Zc7rciKB8a-YGmtN0SNIP0",
  authDomain: "jeko-b63b0.firebaseapp.com",
  databaseURL: "https://jeko-b63b0-default-rtdb.firebaseio.com",
  projectId: "jeko-b63b0",
  storageBucket: "jeko-b63b0.firebasestorage.app",
  messagingSenderId: "848121286734",
  appId: "1:848121286734:web:7c939b1bffa96d0a31331f"
});
export const auth = getAuth(app);
export const db = getDatabase(app);
export const R = p => ref(db, p);
export { get, set, push, update, remove, onValue, runTransaction, query, orderByKey, orderByChild, equalTo, limitToLast };
