// Trial scope: callers must use closeModal for every managed close until
// additional modal types are migrated to this manager.
const managedModalIds = new Set<string>();
let sceneTransitionTimer: number | null = null;
let sceneTransitionCleanupTimer: number | null = null;

type SceneTransition = 'cooking' | 'compost';

const SCENE_TRANSITION_COPY: Record<SceneTransition, { title: string; caption: string }> = {
  cooking: { title: '料理のじゅんび中', caption: '食材をもって 厨房へてくてく……' },
  compost: { title: '丘へおでかけ中', caption: '土のにおいに さそわれて……' },
};

function playScreenTransition(scene: SceneTransition, enter: () => void): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen) {
    enter();
    return;
  }

  if (sceneTransitionTimer !== null) clearTimeout(sceneTransitionTimer);
  if (sceneTransitionCleanupTimer !== null) clearTimeout(sceneTransitionCleanupTimer);
  screen.classList.remove('is-active', 'is-exiting');
  screen.dataset.scene = scene;
  const copy = SCENE_TRANSITION_COPY[scene];
  const title = document.getElementById('scene-transition-title');
  const caption = document.getElementById('scene-transition-caption');
  if (title) title.textContent = copy.title;
  if (caption) caption.textContent = copy.caption;
  screen.setAttribute('aria-hidden', 'false');
  void screen.offsetWidth;
  screen.classList.add('is-active');
  enter();

  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reduceMotion ? 100 : 820;
  sceneTransitionTimer = window.setTimeout(() => {
    screen.classList.add('is-exiting');
    screen.setAttribute('aria-hidden', 'true');
    sceneTransitionTimer = null;
    sceneTransitionCleanupTimer = window.setTimeout(() => {
      screen.classList.remove('is-active', 'is-exiting');
      sceneTransitionCleanupTimer = null;
    }, 320);
  }, duration);
}

function openModal(modalId: string, display = 'flex'): boolean {
  const modal = document.getElementById(modalId);
  if (!modal) return false;
  modal.style.display = display;
  managedModalIds.add(modalId);
  return true;
}

function closeModal(modalId: string): boolean {
  const modal = document.getElementById(modalId);
  if (!modal) return false;
  modal.style.display = 'none';
  managedModalIds.delete(modalId);
  return true;
}

function isAnyModalOpen(): boolean {
  return managedModalIds.size > 0;
}
