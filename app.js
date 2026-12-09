import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, updateProfile
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, addDoc, query, where,
  orderBy, onSnapshot, serverTimestamp, getDocs, updateDoc, arrayUnion
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import {
  getStorage, ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js";

// Add your Firebase web-app settings here to enable real accounts and cross-device chat.
const firebaseConfig = {
  apiKey: "AIzaSyCVLyLk0POqtvMdfAb1fq4mtpBIOjb4Msk",
  authDomain: "chatwave-b9e9d.firebaseapp.com",
  projectId: "chatwave-b9e9d",
  storageBucket: "chatwave-b9e9d.firebasestorage.app",
  messagingSenderId: "626020027248",
  appId: "G-9Q7VQQDJY0"
};
const configured = !Object.values(firebaseConfig).some(v => v.startsWith("PASTE_"));
let auth, db, storage;
if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app); db = getFirestore(app); storage = getStorage(app);
}

const $ = id => document.getElementById(id);
const authView = $("authView"), appView = $("appView");
let mode = "login", user = null, activeChat = null, unsubscribeMessages = null, unsubscribeChats = null;
let recorder = null, recordedChunks = [], recording = false, deferredInstall = null;
const demo = { users: [], chats: [], messages: {} };

function showMessage(id, text, bad=false) {
  const el = $(id); el.textContent = text; el.style.color = bad ? "#b23b32" : "";
}
function setMode(next) {
  mode = next;
  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");
  $("nameLabel").hidden = mode !== "register";
  $("authSubmit").textContent = mode === "register" ? "Create account" : "Log in";
  $("password").autocomplete = mode === "register" ? "new-password" : "current-password";
}
$("loginTab").onclick = () => setMode("login");
$("registerTab").onclick = () => setMode("register");

$("authForm").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;
  const name = $("displayName").value.trim() || email.split("@")[0];
  try {
    if (configured) {
      if (mode === "register") {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(credential.user, { displayName: name });
        await setDoc(doc(db, "users", credential.user.uid), {
          displayName: name, email, createdAt: serverTimestamp()
        });
      } else await signInWithEmailAndPassword(auth, email, password);
    } else {
      if (mode === "register") {
        if (demo.users.some(u => u.email === email)) throw new Error("That demo email is already registered on this device.");
        demo.users.push({ email, password, name, uid: crypto.randomUUID() });
      }
      const found = demo.users.find(u => u.email === email && u.password === password);
      if (!found) throw new Error("Demo account not found. Choose Create account first. Demo accounts stay on this device.");
      enterApp({ uid: found.uid, email: found.email, displayName: found.name });
    }
    showMessage("authMessage", "");
  } catch (err) { showMessage("authMessage", err.message || "Something went wrong.", true); }
});

function enterApp(account) {
  user = account; authView.hidden = true; appView.hidden = false; $("logoutBtn").hidden = false;
  $("profileName").textContent = account.displayName || "ChatWave user";
  $("profileEmail").textContent = account.email || "";
  $("profileUid").textContent = "Your UID: " + account.uid;
  $("avatar").textContent = (account.displayName || account.email || "C")[0].toUpperCase();
  if (configured) watchChats(); else renderChats();
}
function leaveApp() {
  if (unsubscribeMessages) unsubscribeMessages();
  if (unsubscribeChats) unsubscribeChats();
  user = null; activeChat = null; authView.hidden = false; appView.hidden = true; $("logoutBtn").hidden = true;
  $("conversationView").hidden = true; $("welcomeState").hidden = false;
}
$("logoutBtn").onclick = async () => { if (configured) await signOut(auth); else leaveApp(); };

function chatId(a,b) { return [a,b].sort().join("__"); }
$("startChatForm").addEventListener("submit", async e => {
  e.preventDefault();
  const friendUidInput = $("friendEmail").value.trim();
  if (!configured) {
    const friend = demo.users.find(u => u.uid === friendUidInput);
    if (!friend) return showMessage("friendMessage", "For demo mode, register a second account on this same device first.", true);
    if (friend.uid === user.uid) return showMessage("friendMessage", "Choose another account.", true);
    const id = chatId(user.uid, friend.uid);
    if (!demo.chats.some(c => c.id === id)) demo.chats.push({ id, members: [user.uid,friend.uid], names: [user.displayName,friend.name], emails: [user.email,friend.email] });
    renderChats(); openChat({ id, friendName: friend.name, friendUid: friend.uid });
    return;
  }
  try {
    const friendDoc = await getDoc(doc(db, "users", friendUidInput));
    if (!friendDoc.exists()) return showMessage("friendMessage", "No account found with that UID.", true);
    const friend = { uid: friendDoc.id, ...friendDoc.data() };
    if (friend.uid === user.uid) return showMessage("friendMessage", "Choose another account.", true);
    const id = chatId(user.uid, friend.uid);
    await setDoc(doc(db,"conversations",id), {
      members: [user.uid,friend.uid].sort(),
      memberNames: { [user.uid]: user.displayName || user.email, [friend.uid]: friend.displayName || friend.email },
      updatedAt: serverTimestamp()
    }, { merge: true });
    showMessage("friendMessage", "Chat opened.");
    openChat({ id, friendName: friend.displayName || friend.email, friendUid: friend.uid });
  } catch(err) { showMessage("friendMessage", err.message, true); }
});

function renderChats(items=demo.chats) {
  const list = $("chatList"); list.replaceChildren();
  if (!items.length) { list.innerHTML = '<p class="empty">No conversations yet.</p>'; return; }
  items.forEach(c => {
    const otherUid = c.members.find(m => m !== user.uid);
    const name = c.friendName || c.memberNames?.[otherUid] || c.emails?.[c.members.indexOf(otherUid)] || "Chat";
    const btn = document.createElement("button"); btn.className = "chat-item" + (activeChat?.id === c.id ? " active" : "");
    const avatar = document.createElement("span"); avatar.className = "avatar"; avatar.textContent = name[0].toUpperCase();
    const title = document.createElement("span"); title.textContent = name;
    btn.append(avatar,title); btn.onclick = () => openChat({ id:c.id, friendName:name, friendUid:otherUid });
    list.append(btn);
  });
}
function watchChats() {
  unsubscribeChats?.();
  unsubscribeChats = onSnapshot(query(collection(db,"conversations"), where("members","array-contains",user.uid)), snap => {
    renderChats(snap.docs.map(d => ({ id:d.id, ...d.data() })));
  }, err => showMessage("friendMessage", err.message, true));
}

function openChat(chat) {
  activeChat = chat;
  $("welcomeState").hidden = true;
  $("conversationView").hidden = false;
  $("chatTitle").textContent = chat.friendName;
  $("chatSubtitle").textContent = "Private conversation";
  $("chatAvatar").textContent = (chat.friendName || "?")[0].toUpperCase();

  renderChats();

  if (unsubscribeMessages) unsubscribeMessages();

  if (configured) {
    const q = query(
      collection(db, "conversations", chat.id, "messages"),
      orderBy("createdAt", "asc")
    );

    unsubscribeMessages = onSnapshot(q, snap => {
      const items = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      renderMessages(items);

      snap.docs.forEach(async d => {
        const m = d.data();
        if (m.senderId === user.uid) return;

        const delivered = Array.isArray(m.deliveredTo) &&
          m.deliveredTo.includes(user.uid);
        const read = Array.isArray(m.readBy) &&
          m.readBy.includes(user.uid);

        if (delivered && read) return;

        const changes = {};
        if (!delivered) changes.deliveredTo = arrayUnion(user.uid);
        if (!read) changes.readBy = arrayUnion(user.uid);

        try {
          await updateDoc(
            doc(db, "conversations", chat.id, "messages", d.id),
            changes
          );
        } catch (err) {
          console.error("Message status update failed:", err);
        }
      });
    });
  } else {
    renderMessages(demo.messages[chat.id] || []);
  }

  if (configured) {
    const q = query(collection(db,"conversations",chat.id,"messages"), orderBy("createdAt","asc"));
    unsubscribeMessages = onSnapshot(q, snap => renderMessages(snap.docs.map(d => ({id:d.id,...d.data()}))));
  } else renderMessages(demo.messages[chat.id] || []);
}

function renderMessages(items) {
  const box = $("messages");
  box.replaceChildren();

  items.forEach(m => {
    const mine = m.senderId === user.uid;

    const bubble = document.createElement("div");
    bubble.className = "bubble" + (mine ? " mine" : "");

    if (m.type === "text") {
      bubble.append(document.createTextNode(m.text || ""));
    }

    if (m.type === "photo") {
      const img = document.createElement("img");
      img.src = m.url;
      img.alt = "Shared photo";
      bubble.append(img);
    }

    if (m.type === "voice") {
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = m.url;
      bubble.append(audio);
    }

    const footer = document.createElement("small");

    const time = m.createdAt?.toDate
      ? m.createdAt.toDate().toLocaleTimeString()
      : "Just now";

    footer.textContent = time;

    if (mine) {
      const checks = document.createElement("span");

      const delivered = Array.isArray(m.deliveredTo) &&
        m.deliveredTo.includes(activeChat.friendUid);

      const read = Array.isArray(m.readBy) &&
        m.readBy.includes(activeChat.friendUid);

      checks.textContent = read ? " ✓✓" : delivered ? " ✓✓" : " ✓";
      checks.style.color = read ? "#34B7F1" : "inherit";

      footer.append(checks);
    }

    bubble.append(footer);
    box.append(bubble);
  });

  box.scrollTop = box.scrollHeight;
}

$("composer").addEventListener("submit", async e => {
  e.preventDefault(); const text = $("messageInput").value.trim();
  if (!text) return;
  try { await sendMessage(text); $("messageInput").value = ""; }
  catch(err) { alert("Message could not be sent: " + err.message); }
});
async function uploadMedia(file,type) {
  if (!activeChat || !file) return;
  if (file.size > 12*1024*1024) return alert("Please choose a file smaller than 12 MB.");
  try {
    let url;
    if (configured) {
      const path = `chatMedia/${activeChat.id}/${user.uid}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      const objectRef = ref(storage,path); await uploadBytes(objectRef,file); url = await getDownloadURL(objectRef);
      await addDoc(collection(db,"conversations",activeChat.id,"messages"), {
        senderId:user.uid,type,url,createdAt:serverTimestamp()
      });
    } else {
      url = URL.createObjectURL(file);
      demo.messages[activeChat.id] ||= [];
      demo.messages[activeChat.id].push({senderId:user.uid,type,url});
      renderMessages(demo.messages[activeChat.id]);
    }
  } catch(err) { alert("Upload failed: " + err.message); }
}
$("photoInput").addEventListener("change", e => { const f=e.target.files[0]; if(f) uploadMedia(f,"photo"); e.target.value=""; });

$("recordBtn").onclick = async () => {
  if (!activeChat) return alert("Open a conversation first.");
  if (!recording) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return alert("Voice recording needs a supported browser and a secure HTTPS website.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:true});
      recordedChunks = []; recorder = new MediaRecorder(stream);
      recorder.ondataavailable = e => { if(e.data.size) recordedChunks.push(e.data); };
      recorder.onstop = async () => {
        const blob = new Blob(recordedChunks,{type:recorder.mimeType || "audio/webm"});
        const file = new File([blob],`voice-${Date.now()}.webm`,{type:blob.type});
        await uploadMedia(file,"voice"); stream.getTracks().forEach(t=>t.stop());
      };
      recorder.start(); recording = true; $("recordBtn").textContent = "■"; $("recordingNotice").hidden = false;
    } catch(err) { alert("Microphone permission was not granted: " + err.message); }
  } else {
    recorder.stop(); recording = false; $("recordBtn").textContent = "♫"; $("recordingNotice").hidden = true;
  }
};

if (configured) {
  $("connectionState").textContent = "Firebase connected";
  onAuthStateChanged(auth, account => account ? enterApp(account) : leaveApp());
} else {
  $("connectionState").textContent = "Demo mode";
  showMessage("authMessage","Demo mode: create an account here to preview the interface. Demo accounts and messages stay only in this browser and are not sent to anyone.");
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.warn));
}
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall=e; $("installBtn").hidden=false; });
$("installBtn").onclick = async () => { if(!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall=null; $("installBtn").hidden=true; };
