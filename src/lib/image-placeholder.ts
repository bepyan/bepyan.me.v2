import sharp from 'sharp';

export interface ImagePlaceholder {
  width: number;
  height: number;
  placeholder: {
    backgroundImage: string;
    backgroundSize: string;
  };
}

export const getImagePlaceholder = async (
  buffer: Buffer,
): Promise<ImagePlaceholder> => {
  const image = sharp(buffer);
  const { width, height } = await image.metadata();
  const png = await image
    .resize(4, 4, { fit: 'inside' })
    .modulate({ saturation: 1.2 })
    .png()
    .toBuffer();
  const base64 = png.toString('base64');

  return {
    width,
    height,
    placeholder: {
      backgroundImage: `url(data:image/png;base64,${base64})`,
      backgroundSize: '100% 100%',
    },
  };
};
