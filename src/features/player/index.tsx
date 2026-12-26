import { computed, signal } from '@preact/signals';
import { FARM, HOMES } from '../../data/farm';
import { GOODS, GOODS_IDS } from '../../data/goods';
import { selectStorageUsage } from '../../game';
import { count } from '../../game/inventory';
import { Backpack, GoodIcon, Hand } from '../../ui/icons';
import type { ModelHandle } from '../../world/api';
import type { Feature, FeatureContext } from '../contracts';
import { Joystick, type StickInput } from './joystick';

const PANEL = 'backpack';
const WALK_SPEED = 5.4;
const REACH = 4.6;

/** Static buildings the farmer walks around instead of clipping straight through. */
const STATIC_OBSTACLES: ReadonlyArray<{ x: number; z: number; r: number }> = [
  { x: HOMES.farmhouse.x, z: HOMES.farmhouse.z, r: 2.9 },
  { x: -6, z: -5.4, r: 1.25 }, // water well
  { x: -2.6, z: -7.8, r: 1.2 }, // apple tree
];

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * The player's farmer character, virtual joystick, backpack inventory panel, and the
 * hand action button that interacts with the nearest plot, animal, decoration or neighbor.
 */
export const player: Feature = {
  id: 'player',
  mount(ctx: FeatureContext) {
    const { state, ui, world } = ctx;

    // Start in front of the plots looking into the farm, matching the reference third-person view.
    const pos = { x: 0, z: 4.3 };
    let facing = Math.PI;
    let walkPhase = 0;
    let avatar: ModelHandle | null = null;
    let stick: StickInput = { x: 0, y: 0 };

    const nearTarget = signal<string | null>(null);
    const hasNear = computed(() => nearTarget.value !== null);
    const totalStored = computed(() => {
      const silo = selectStorageUsage(state.value, 'silo');
      const barn = selectStorageUsage(state.value, 'barn');
      return silo.used + barn.used;
    });

    void world
      .addModel('farmer', {
        position: { x: pos.x, y: 0, z: pos.z },
        rotationY: facing,
      })
      .then((handle) => {
        avatar = handle;
      })
      .catch((error: unknown) => {
        console.warn('The farmer character could not be placed', error);
      });

    // ---- Virtual joystick (bottom-left).
    ui.mountJoystick(<Joystick onChange={(vec) => (stick = vec)} />);

    // ---- Backpack inventory panel (small button, bottom-right).
    function openBackpack(): void {
      const BackpackPanel = () => {
        const game = state.value;
        const silo = selectStorageUsage(game, 'silo');
        const barn = selectStorageUsage(game, 'barn');
        const crops = GOODS_IDS.filter((id) => GOODS[id].kind === 'crop');
        const products = GOODS_IDS.filter((id) => GOODS[id].kind === 'product');

        return (
          <div class="la-list">
            <div class="la-pack-head">
              <strong>Silo (crops)</strong>
              <span>
                {silo.used}/{silo.capacity}
              </span>
            </div>
            <div class="la-pack-grid">
              {crops.map((id) => {
                const qty = count(game, id);
                return (
                  <div class={`la-pack-item${qty === 0 ? ' la-pack-item--empty' : ''}`} key={id}>
                    <GoodIcon id={id} size={24} />
                    <span class="la-pack-item__name">{GOODS[id].name}</span>
                    <span class="la-pack-item__qty">{qty}</span>
                  </div>
                );
              })}
            </div>

            <div class="la-pack-head">
              <strong>Barn (goods)</strong>
              <span>
                {barn.used}/{barn.capacity}
              </span>
            </div>
            <div class="la-pack-grid">
              {products.map((id) => {
                const qty = count(game, id);
                return (
                  <div class={`la-pack-item${qty === 0 ? ' la-pack-item--empty' : ''}`} key={id}>
                    <GoodIcon id={id} size={24} />
                    <span class="la-pack-item__name">{GOODS[id].name}</span>
                    <span class="la-pack-item__qty">{qty}</span>
                  </div>
                );
              })}
            </div>

            <div class="la-pack-links">
              <button
                type="button"
                class="la-action"
                onClick={() => {
                  if (!ui.open('orders')) ui.toast('Finish the planting step to unlock orders!');
                }}
              >
                Orders
              </button>
              <button
                type="button"
                class="la-action la-action--primary"
                onClick={() => {
                  if (!ui.open('shop')) ui.toast('Deliver your first order to unlock the shop!');
                }}
              >
                Shop
              </button>
            </div>
          </div>
        );
      };
      ui.panel.open({ id: PANEL, title: 'Backpack', content: <BackpackPanel /> });
    }

    // ---- Hand button (large primary action, bottom-right): interacts with the nearest target.
    function interact(): void {
      if (ui.isBusy()) return;
      const targetId = nearTarget.value ?? findNearestTarget(REACH * 1.4);
      if (!targetId) {
        ui.toast('Walk closer to a plot, animal, or Emma to interact.');
        return;
      }
      const box = world.pickableBox(targetId);
      if (box && avatar) {
        facing = Math.atan2(box.position.x - pos.x, box.position.z - pos.z);
        avatar.group.rotation.y = facing;
      }
      world.activateTarget(targetId);
    }

    ui.addAction({
      id: 'backpack',
      label: 'Backpack',
      icon: <Backpack size={24} />,
      size: 'small',
      badge: totalStored,
      onClick: openBackpack,
    });
    ui.addAction({
      id: 'interact',
      label: 'Interact',
      icon: <Hand size={30} />,
      size: 'large',
      highlight: hasNear,
      onClick: interact,
    });

    function findNearestTarget(maxDist: number): string | null {
      let bestId: string | null = null;
      let bestDist = maxDist;
      for (const id of world.targets()) {
        const box = world.pickableBox(id);
        if (!box) continue;
        // Distance to the edge of the target's footprint so wide buildings are easy to reach.
        const edgeX = Math.max(0, Math.abs(box.position.x - pos.x) - box.size.x * 0.45);
        const edgeZ = Math.max(0, Math.abs(box.position.z - pos.z) - box.size.z * 0.45);
        const dist = Math.hypot(edgeX, edgeZ);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = id;
        }
      }
      return bestId;
    }

    function pushOutOfObstacles(): void {
      pos.x = Math.min(FARM.maxX - 0.8, Math.max(FARM.minX + 0.8, pos.x));
      pos.z = Math.min(FARM.maxZ - 0.8, Math.max(FARM.minZ + 0.8, pos.z));
      for (const obstacle of STATIC_OBSTACLES) {
        const dx = pos.x - obstacle.x;
        const dz = pos.z - obstacle.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < obstacle.r) {
          pos.x = obstacle.x + (dx / dist) * obstacle.r;
          pos.z = obstacle.z + (dz / dist) * obstacle.r;
        }
      }
      // Keep the farmer from standing inside owned producer buildings.
      for (const id of world.targets()) {
        if (!id.startsWith('producer:')) continue;
        const box = world.pickableBox(id);
        if (!box) continue;
        const radius = Math.min(box.size.x, box.size.z) * 0.38;
        const dx = pos.x - box.position.x;
        const dz = pos.z - box.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < radius) {
          pos.x = box.position.x + (dx / dist) * radius;
          pos.z = box.position.z + (dz / dist) * radius;
        }
      }
    }

    let lastNear: string | null = null;
    ctx.onFrame((dt) => {
      const busy = ui.isBusy();
      const mag = busy ? 0 : Math.hypot(stick.x, stick.y);
      const speedFactor = Math.min(1, mag);

      if (speedFactor > 0.01) {
        const yaw = world.cameraYaw();
        const moveX = stick.x * Math.cos(yaw) + stick.y * Math.sin(yaw);
        const moveZ = -stick.x * Math.sin(yaw) + stick.y * Math.cos(yaw);
        pos.x += moveX * WALK_SPEED * dt;
        pos.z += moveZ * WALK_SPEED * dt;
        pushOutOfObstacles();

        const targetAngle = Math.atan2(moveX, moveZ);
        const diff = wrapAngle(targetAngle - facing);
        facing = wrapAngle(facing + diff * (1 - Math.exp(-12 * dt)));
        walkPhase += dt * (9.5 + 3.5 * speedFactor);

        // Camera smoothly follows the farmer while walking.
        world.panTo({ x: pos.x, y: FARM.groundY, z: pos.z });
      }

      if (avatar) {
        const group = avatar.group;
        group.position.x = pos.x;
        group.position.z = pos.z;
        group.rotation.y = facing;
        if (speedFactor > 0.01) {
          const bounce = Math.abs(Math.sin(walkPhase)) * 0.095 * speedFactor;
          const sway = Math.sin(walkPhase) * 0.055 * speedFactor;
          const lean = 0.065 * speedFactor;
          group.position.y = bounce;
          group.rotation.z = sway;
          group.rotation.x = lean;
        } else {
          const settle = 1 - Math.exp(-10 * dt);
          group.position.y += (0 - group.position.y) * settle;
          group.rotation.z += (0 - group.rotation.z) * settle;
          group.rotation.x += (0 - group.rotation.x) * settle;
        }
      }

      const found = findNearestTarget(REACH);
      if (found !== lastNear) {
        lastNear = found;
        nearTarget.value = found;
      }
    });
  },
};
