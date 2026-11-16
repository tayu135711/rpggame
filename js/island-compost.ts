interface CompostSaveState {
  growth: number;
  berries: number;
  nuts: number;
}

let compostGrowth = 0;
let compostBerries = 0;
let compostNuts = 0;
let compostGrowthAnimationTimer: number | null = null;

const COMPOST_STAGE_THRESHOLDS = [0, 1, 3, 6, 10];
const COMPOST_STAGE_NAMES = ['土の丘', '草の丘', '花の丘', '実りのしげみ', '木の実の木'];
const compostHill = new THREE.Group();
compostHill.position.set(6.4, 0, 2.8);
// 2026/11/16 変更: たい肥の丘はイベントステージ(実りのオアシス)へ移設するため、島(islandScene)へは追加しない
(window as any).compostHill = compostHill;

function getCompostStage(growth: number = compostGrowth): number {
  let stage = 0;
  COMPOST_STAGE_THRESHOLDS.forEach((threshold, index) => {
    if (growth >= threshold) stage = index;
  });
  return stage;
}

function isCompostUnlocked(): boolean {
  // 2026/11/09 調整: ゲーム開始直後は不要な土山で島を狭く見せないよう、ステージ1クリア(島拡張)で開放
  if (typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() < 1) {
    return false;
  }
  return true;
}

function isCompostEligible(fighter: Fighter | null | undefined): fighter is Fighter {
  return !!fighter
    && box.includes(fighter)
    && !party.includes(fighter)
    && !fighter.isTrainer
    && !fighter.isGuestNPC
    && !fighter.isDrawnAlly
    && typeof isFreshnessTarget === 'function'
    && isFreshnessTarget(fighter)
    && getDeadlineType(fighter) === 'use'
    && getFreshnessStatus(fighter) === FRESHNESS_STATUS.SPOILED;
}

function disposeCompostHillContents(): void {
  while (compostHill.children.length) {
    const child = compostHill.children[0];
    compostHill.remove(child);
    child.traverse((object: any) => {
      object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material: any) => material?.dispose?.());
    });
  }
}

function addCompostMesh(geometry: any, color: number, x: number, y: number, z: number): void {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  compostHill.add(mesh);
}

function updateCompostHillAppearance(): void {
  disposeCompostHillContents();
  compostHill.visible = isCompostUnlocked();
  if (!compostHill.visible) return;
  const stage = getCompostStage();
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 14, 8),
    new THREE.MeshStandardMaterial({ color: stage === 0 ? 0x8a6743 : 0x71533b, roughness: 1 }),
  );
  mound.scale.set(1.25, 0.38, 0.9);
  mound.position.y = 0.12;
  mound.receiveShadow = true;
  compostHill.add(mound);
  // たい肥場を囲む素朴な木の杭 (菜園・たい肥場らしさを演出)
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 1.6 - 0.8;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.045, 0.32, 6),
      new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.9 })
    );
    post.position.set(Math.cos(angle) * 1.15, 0.15, Math.sin(angle) * 0.92);
    post.castShadow = true;
    compostHill.add(post);
  }

  if (stage >= 1) {
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      addCompostMesh(
        new THREE.ConeGeometry(0.07, 0.28 + (i % 3) * 0.04, 5),
        0x4c9a49,
        Math.cos(angle) * 0.62,
        0.28,
        Math.sin(angle) * 0.45,
      );
    }
  }

  if (stage >= 2) {
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const flower = new THREE.Group();
      flower.position.set(Math.cos(angle) * 0.52, 0.33, Math.sin(angle) * 0.38);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.022, 0.18, 5),
        new THREE.MeshStandardMaterial({ color: 0x3f7d3c }),
      );
      stem.position.y = 0.08;
      flower.add(stem);
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 8, 6),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0xffc857 : 0xf58fba }),
      );
      bloom.position.y = 0.19;
      flower.add(bloom);
      compostHill.add(flower);
    }
  }

  if (stage >= 3) {
    addCompostMesh(new THREE.SphereGeometry(0.12, 8, 6), 0xe8756d, -0.38, 0.42, 0.04);
    addCompostMesh(new THREE.SphereGeometry(0.12, 8, 6), 0xd95159, 0.28, 0.43, -0.2);
  }

  if (stage >= 4) {
    addCompostMesh(new THREE.CylinderGeometry(0.11, 0.16, 1.05, 7), 0x80522e, 0, 0.82, -0.03);
    addCompostMesh(new THREE.SphereGeometry(0.63, 10, 8), 0x4a8f48, 0, 1.48, -0.03);
    addCompostMesh(new THREE.SphereGeometry(0.1, 8, 6), 0xe9aa38, -0.34, 1.5, 0.35);
    addCompostMesh(new THREE.SphereGeometry(0.1, 8, 6), 0xe9aa38, 0.31, 1.62, 0.25);
    addCompostMesh(new THREE.SphereGeometry(0.1, 8, 6), 0xe9aa38, 0.05, 1.27, 0.55);
  }
}

function renderCompostModal(animateGrowth = false): void {
  const stage = getCompostStage();
  const status = document.getElementById('compost-stage');
  const progress = document.getElementById('compost-progress');
  const progressTrack = document.querySelector<HTMLElement>('.compost-progress-track');
  const ingredients = document.getElementById('compost-ingredients');
  const next = document.getElementById('compost-next');
  const art = document.querySelector<HTMLElement>('.compost-hill-art');
  if (status) status.textContent = `${COMPOST_STAGE_NAMES[stage]}　たい肥 ${compostGrowth}こ`;
  if (art) {
    art.dataset.stage = String(stage);
    art.setAttribute('aria-label', `${COMPOST_STAGE_NAMES[stage]}のたい肥の丘`);
    art.classList.toggle('has-grass', stage >= 1);
    art.classList.toggle('has-flowers', stage >= 2);
    art.classList.toggle('has-fruit', stage >= 3);
    art.classList.toggle('has-tree', stage >= 4);
    if (animateGrowth) {
      art.classList.remove('is-growing');
      void art.offsetWidth;
      art.classList.add('is-growing');
      if (compostGrowthAnimationTimer !== null) clearTimeout(compostGrowthAnimationTimer);
      compostGrowthAnimationTimer = window.setTimeout(() => {
        art.classList.remove('is-growing');
        compostGrowthAnimationTimer = null;
      }, 1400);
    }
  }
  if (progress) {
    const start = COMPOST_STAGE_THRESHOLDS[stage] ?? 0;
    const end = COMPOST_STAGE_THRESHOLDS[stage + 1];
    const percentage = end === undefined ? 100 : Math.round(((compostGrowth - start) / (end - start)) * 100);
    progress.textContent = end === undefined
      ? '丘は すっかり育ったよ。たい肥をつづけると 木の実が手に入るよ。'
      : `つぎの成長まで あと${Math.max(0, end - compostGrowth)}こ`;
    if (progressTrack) {
      progressTrack.setAttribute('aria-valuenow', String(percentage));
      progressTrack.style.setProperty('--progress', `${percentage}%`);
    }
  }
  if (ingredients) ingredients.textContent = `野いちご ${compostBerries}こ　木の実 ${compostNuts}こ`;
  if (next) next.textContent = stage >= 4 ? '木の実の木が実っているよ' : `つぎは「${COMPOST_STAGE_NAMES[stage + 1]}」に育つよ`;
}

function openCompostModal(): void {
  const modal = document.getElementById('compost-modal');
  if (!modal) return;
  playScreenTransition('compost', () => {
    renderCompostModal();
    modal.style.display = 'flex';
    modal.classList.remove('is-entering');
    void modal.offsetWidth;
    modal.classList.add('is-entering');
    window.setTimeout(() => modal.classList.remove('is-entering'), 1100);
  });
}

function compostBoxMember(index: number): void {
  const fighter = box[index];
  if (!isCompostEligible(fighter)) {
    showToast('たい肥にできるのは 消費期限が切れた仲間だけだよ');
    if (typeof renderBoxRoster === 'function') renderBoxRoster();
    return;
  }

  const name = fighter.name;
  openConfirmDialog({
    message: `${name}を たい肥にして、丘を育てる？ この仲間はボックスからいなくなるよ。`,
    yesLabel: 'たい肥にする',
    noLabel: 'やめる',
    onYes: () => {
      const currentIndex = box.indexOf(fighter);
      if (currentIndex < 0 || !isCompostEligible(fighter)) {
        showToast('この仲間は もう たい肥にできないよ');
        return;
      }

      box.splice(currentIndex, 1);
      compostGrowth++;
      const stage = getCompostStage();
      if (stage >= 2) compostBerries++;
      if (stage >= 3) compostNuts++;
      updateCompostHillAppearance();
      renderCompostModal(true);
      showToast(stage >= 3
        ? `${name}が丘の栄養になった！ 野いちごと木の実を ひろったよ`
        : stage >= 2
          ? `${name}が丘の栄養になった！ 野いちごを ひろったよ`
          : `${name}が丘の栄養になった！ 丘が育ったよ`);
      if (typeof SFX !== 'undefined') SFX.save?.();
      if (typeof saveGame === 'function' && !saveGame(false)) {
        showToast('丘は育ったけれど、セーブに しっぱいしました…');
      }
      if (typeof renderBoxRoster === 'function') renderBoxRoster();
    },
  });
}

function getCompostSaveState(): CompostSaveState {
  return { growth: compostGrowth, berries: compostBerries, nuts: compostNuts };
}

function restoreCompostSaveState(state: Partial<CompostSaveState> | null | undefined): void {
  compostGrowth = Math.max(0, Math.floor(Number(state?.growth) || 0));
  compostBerries = Math.max(0, Math.floor(Number(state?.berries) || 0));
  compostNuts = Math.max(0, Math.floor(Number(state?.nuts) || 0));
  updateCompostHillAppearance();
  renderCompostModal();
}

updateCompostHillAppearance();
document.getElementById('btn-open-compost')?.addEventListener('click', openCompostModal);
document.getElementById('btn-compost-close')?.addEventListener('click', () => {
  const modal = document.getElementById('compost-modal');
  if (modal) {
    modal.classList.remove('is-entering');
    modal.style.display = 'none';
  }
});
window.isCompostEligible = isCompostEligible;
window.compostBoxMember = compostBoxMember;
window.getCompostSaveState = getCompostSaveState;
window.restoreCompostSaveState = restoreCompostSaveState;
window.updateCompostHillAppearance = updateCompostHillAppearance;
window.openCompostModal = openCompostModal;
(window as any).compostHill = compostHill;
