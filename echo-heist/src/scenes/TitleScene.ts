import Phaser from 'phaser';

/**
 * The old job list. The city's district job boards replaced it; the key stays so anything
 * that still starts 'title' lands in the city.
 */
export default class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    this.scene.start('city');
  }
}
