// Pure model for one foreground navigation. No browser access or credential input.
export function decide(s) {
  if (s.logout) return 'pause';
  if (s.paused || !s.top || !s.active) return 'idle';
  if (s.error || s.challenge || s.userEditing) return 'manual';
  if (s.studentHome && s.allCourses) return 'success';
  if (s.expired || s.otherTabBusy) return 'idle';
  if (s.submitted) return 'wait-return';
  if (s.learnLanding && s.singleLoginButton)
    return s.started ? 'manual' : 'start-sso';
  if (!s.started || !s.idForm || s.service !== '网络学堂2018') return 'idle';
  if (!s.verifiedControls) return 'manual';
  if (!s.usernamePresent || !s.passwordPresent)
    return s.timedOut ? 'manual' : 'wait-fill';
  return s.autoFilled && s.stable ? 'submit-once' : 'manual';
}
