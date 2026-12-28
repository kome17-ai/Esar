/* Words for the screens that copy the app. English and French are written here; the other
   languages go through the same translator as posts. */
import { lang } from "./i18n.js";
import { label } from "./translate.js";

const FR = {
  "Insights": "Statistiques",
  "Overview": "Vue d'ensemble",
  "Your performance over the last 30 days": "Vos performances des 30 derniers jours",
  "Views": "Vues",
  "Followers": "Abonnés",
  "Following": "Abonnements",
  "vs previous 30 days": "par rapport aux 30 jours précédents",
  "Engagement": "Engagement",
  "likes": "j'aime",
  "comments": "commentaires",
  "Likes": "J'aime",
  "Comments": "Commentaires",
  "Content performance": "Performance du contenu",
  "Your best-performing content in the last 30 days": "Votre meilleur contenu des 30 derniers jours",
  "No posts in the last 30 days": "Aucune publication ces 30 derniers jours",
  "Audience": "Audience",
  "Earnings": "Revenus",
  "See your earnings and request payouts in the Esar app.": "Consultez vos revenus et demandez un paiement dans l'application Esar.",
  "Updated": "Mis à jour",
  "Voice call": "Appel vocal",
  "Video call": "Appel vidéo",
  "Calling…": "Appel en cours…",
  "Connecting…": "Connexion…",
  "Waiting for the other person…": "En attente de l'autre personne…",
  "Incoming video call": "Appel vidéo entrant",
  "Incoming voice call": "Appel vocal entrant",
  "Call ended": "Appel terminé",
  "Call declined": "Appel refusé",
  "The call could not connect": "L'appel n'a pas pu se connecter",
  "Calls are not available right now": "Les appels sont indisponibles pour le moment",
  "Allow the camera and microphone to call": "Autorisez la caméra et le micro pour appeler",
  "Allow the microphone to call": "Autorisez le micro pour appeler",
  "Allow the microphone to record": "Autorisez le micro pour enregistrer",
  "Hold to record, release to send": "Maintenez pour enregistrer, relâchez pour envoyer",
  "Slide to cancel": "Glissez pour annuler",
  "This voice note cannot be played": "Impossible de lire ce message vocal",
  "Reply": "Répondre", "Forward": "Transférer", "Forwarded": "Transféré", "Copy": "Copier", "You": "Vous", "Forward to": "Transférer à", "Search people": "Rechercher des personnes",
  "No one found": "Personne trouvée", "Up to 5 people at a time": "5 personnes au maximum à la fois", "That message is no longer here": "Ce message n'est plus là",
  "House": "Maison", "Search the house": "Rechercher dans la maison", "Latest from the house": "Dernières nouvelles de la maison", "Photo / Video": "Photo / Vidéo",
  "Create post": "Créer une publication", "Everyone": "Tout le monde", "Add to your post": "Ajouter à votre publication", "Video": "Vidéo",
  "Share a note, photo or video with the house.": "Partagez une note, une photo ou une vidéo avec la maison.", "Notifications": "Notifications", "No notifications yet": "Aucune notification",
  "Edit profile": "Modifier le profil", "Joined": "Inscrit en", "Reels": "Reels", "Account": "Compte", "Security": "Sécurité", "Privacy": "Confidentialité", "Preferences": "Préférences",
  "Help & information": "Aide et informations", "Your account": "Votre compte", "Password and security": "Mot de passe et sécurité", "Blocked accounts": "Comptes bloqués",
  "Feed preferences": "Préférences du fil", "Appearance": "Apparence", "Help and support": "Aide et assistance", "About Esar": "À propos d'Esar", "Username": "Nom d'utilisateur",
  "Account type": "Type de compte", "Standard account": "Compte standard", "Email verification": "Vérification de l'e-mail", "Email verified": "E-mail vérifié", "Not verified": "Non vérifié",
  "Change password": "Changer le mot de passe", "Account ID": "Identifiant du compte", "Videos": "Vidéos", "Text posts": "Publications texte", "Images": "Images",
  "Following only": "Abonnements seulement", "For you": "Pour vous", "System default": "Réglage du système", "Version": "Version",
  "Set this in the Esar app for now.": "Pour l'instant, réglez ceci dans l'application Esar.",
  "ESAR is a social space to share moments, connect with friends, and discover what's happening.": "ESAR est un espace social pour partager des moments, rester proche de ses amis et découvrir ce qui se passe.",
  "Connect. Discover. Share.": "Connecter. Découvrir. Partager."
};

/* a piece of text to put on the page */
export const w = en => lang() === "en" ? en : lang() === "fr" ? FR[en] || en : label(en);
/* a plain string, for placeholders */
export const s = en => lang() === "fr" ? FR[en] || en : en;
