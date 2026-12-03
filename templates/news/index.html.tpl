<!doctype html>
<html lang="{{LANG}}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={{WIDTH}}, height={{HEIGHT}}" />
    <script src="assets/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: {{WIDTH}}px; height: {{HEIGHT}}px; overflow: hidden; background: #0b1020; }
      #root { position: relative; width: 100%; height: 100%; font-family: sans-serif; color: #fff; }
      #badge { position: absolute; top: {{PAD}}px; left: {{PAD}}px; padding: 14px 28px; background: #e63946; font-size: {{BADGE}}px; font-weight: 700; letter-spacing: 0.08em; }
      #title { position: absolute; top: {{TITLE_TOP}}px; left: {{PAD}}px; right: {{PAD}}px; font-size: {{TITLE}}px; font-weight: 800; line-height: 1.12; }
      .caption { position: absolute; left: {{PAD}}px; right: {{PAD}}px; bottom: {{CAP_BOTTOM}}px; font-size: {{CAPTION}}px; font-weight: 600; line-height: 1.25; opacity: 0; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{{DURATION}}" data-width="{{WIDTH}}" data-height="{{HEIGHT}}">
      <div id="badge" class="clip" data-start="0" data-duration="{{DURATION}}" data-track-index="0">{{BADGE_TEXT}}</div>
      <h1 id="title" class="clip" data-start="0" data-duration="{{DURATION}}" data-track-index="1">{{TITLE_TEXT}}</h1>
{{CAPTIONS}}
      <audio id="voice" src="assets/narration.mp3" data-start="0" data-duration="{{AUDIO_DURATION}}" data-track-index="9" data-volume="1"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.fromTo("#title", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0);
{{ANIMATIONS}}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
