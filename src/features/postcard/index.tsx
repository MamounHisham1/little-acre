import { Camera } from '../../ui/icons';
import type { Feature } from '../contracts';

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** The postcard entry (M14): a framed picture of the farm, saved as a PNG. */
export const postcard: Feature = {
  id: 'postcard',
  mount(ctx) {
    const { ui, world, state } = ctx;
    ui.addButton({
      id: 'postcard',
      label: 'Postcard',
      icon: <Camera size={20} />,
      area: 'menu',
      onClick: () => {
        ui.panel.close('settings');
        void takePostcard();
      },
    });

    async function takePostcard(): Promise<void> {
      // Hide the interface for the picture, then bring it straight back.
      world.setUiHidden(true);
      await nextFrame();
      await nextFrame();
      const blob = await world.screenshot();
      world.setUiHidden(false);

      const image = await createImageBitmap(blob);
      const border = 48;
      const caption = 150;
      const canvas = document.createElement('canvas');
      canvas.width = image.width + border * 2;
      canvas.height = image.height + border * 2 + caption;
      const context = canvas.getContext('2d');
      if (!context) {
        ui.toast('The postcard could not be saved', 'error');
        return;
      }
      context.fillStyle = '#fff8e7';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, border, border);
      context.fillStyle = '#2f3a26';
      context.font = `bold ${Math.round(canvas.width / 17)}px system-ui, sans-serif`;
      context.fillText('Little Acre', border, image.height + border + 72);
      context.fillStyle = '#5d6a4e';
      context.font = `${Math.round(canvas.width / 32)}px system-ui, sans-serif`;
      context.fillText(
        `Level ${state.value.player.level} · ${new Date().toLocaleDateString()}`,
        border,
        image.height + border + 116,
      );
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `little-acre-level-${state.value.player.level}.png`;
      link.click();
      ui.toast('Postcard saved', 'success');
    }
  },
};
