const FIRST = 'Abby Aiden Alejandra Amara Andre Anh Ben Bethany Caleb Cami Carlos Chloe Daniel Destiny Diego Elena Eli Emmanuel Faith Gabe Grace Hannah Isaac Jada Jordan Josiah Kayla Levi Lucía Maddie Malik Mei Micah Naomi Noah Olivia Priya Riley Seth Zoë'.split(' ');
const LAST = 'Adams Bailey Brooks Castillo Chen Cole Davis Edwards Fernández Foster Garcia Hall Harris Howard Jackson Kim Lee Lewis Martin Mitchell Montgomery-Alexander Nguyen Okafor Ortiz Patel Perry Price Reed Rivera Roberts Sanders Scott Shah Taylor Thompson Tran Walker Ward Williams Young'.split(' ');

/** Made-up names for trying the wheel out. No repeats up to 1,600. */
export function sampleNames(count) {
  return Array.from({ length: count }, (_, i) => {
    const shift = Math.floor(i / FIRST.length);
    const n = Math.floor(i / 1600);
    return `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + shift * 3) % LAST.length]}${n ? ` ${n + 1}` : ''}`;
  });
}
