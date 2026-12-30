/** Sales over time. Answers two questions: how much is sold between two moments, and when is a pile gone. */
export class Flow {
  private readonly sold: number[] = [0];

  constructor(private readonly perDay: number[]) {
    for (const cases of perDay) this.sold.push(this.sold[this.sold.length - 1] + cases);
  }

  /** Cases sold from day 0 up to this moment. */
  private upTo(moment: number): number {
    const day = Math.min(Math.floor(moment), this.perDay.length);
    const rest = day < this.perDay.length ? (moment - day) * this.perDay[day] : 0;
    return this.sold[day] + rest;
  }

  between(from: number, to: number): number {
    return to > from ? this.upTo(to) - this.upTo(from) : 0;
  }

  /** The moment a pile of cases is gone when you start selling it at `from`. Infinity if it never is. */
  goneBy(from: number, cases: number): number {
    if (cases <= 0) return from;
    const target = this.upTo(from) + cases;
    for (let day = Math.floor(from); day < this.perDay.length; day++) {
      if (this.sold[day + 1] >= target - 1e-9 && this.perDay[day] > 0) {
        return Math.max(from, day + (target - this.sold[day]) / this.perDay[day]);
      }
    }
    return Infinity;
  }
}
