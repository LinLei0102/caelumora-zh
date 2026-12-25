(() => {
  const save = __INJECT_SAVE__;
  const cur = localStorage.getItem('idle-game-save');
  if (cur && !localStorage.getItem('idle-game-save.player-backup')) {
    localStorage.setItem('idle-game-save.player-backup', cur);
  }
  localStorage.setItem('idle-game-save', save);
  localStorage.setItem('caelumora_lang', 'zh');
  return { applied: true, len: save.length, backedUp: !!localStorage.getItem('idle-game-save.player-backup') };
})()
