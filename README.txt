ESAR web

PUT IT ONLINE (GitHub + Render static site)
1. Replace the old website files in your repository with everything in this folder
   (index.html must be at the top level).
2. Render: Build Command empty, Publish Directory .
3. Firebase console > Authentication > Settings > Authorized domains:
   add your ....onrender.com domain.

TRANSLATION OF POSTS AND COMMENTS
Firebase console > AI Logic: set it up with the "Gemini Developer API".
The menus and buttons work in 22 languages without it.
The free plan has limits; when reached, posts show in their original language.

SIGN UP
The site first tries your OTP server (/send-otp). If the browser cannot reach it,
Firebase sends a verification link by email. To use the code on the web, the server
must allow your website (CORS), for /send-otp, /verify-otp and /auth/account-status.

NOT ON THE WEB
Voice/video calls and recording voice messages. Voice messages from the app can be played.
