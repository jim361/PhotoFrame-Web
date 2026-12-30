// Generate a predictable nonuniform JPEG without bundling a demo photo.
module.exports = async function jpegFixture(page) {
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 575;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#193449');
    gradient.addColorStop(.4, '#57a8ac');
    gradient.addColorStop(.65, '#ffd6a1');
    gradient.addColorStop(1, '#b35749');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .9).split(',')[1];
  });
  return Buffer.from(bytes, 'base64');
};
