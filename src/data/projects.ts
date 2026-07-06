export interface Project {
  id: string;
  title: string;
  description: string;
  repoUrl: string;
  /** Sign board position in road tile-grid units (multiplied by RoadNetwork.tileSize to place it). */
  position: [x: number, z: number];
  /**
   * Sign board facing angle in radians. The fixed isometric camera always
   * views the scene from the same horizontal angle, so PI/4 faces the board
   * straight at the camera (readable regardless of which side of the road
   * the player approaches from) rather than strictly toward one compass
   * direction.
   */
  heading: number;
}

export const projects: Project[] = [
  {
    id: 'rental-advisor',
    title: 'Rental Advisor',
    description: 'A tool for analyzing rental listings.',
    repoUrl: 'https://github.com/ashikvarma11/rental-advisor',
    // On the opposite side of the same cross street from the original
    // in-loop lawn spot: mirrored across the road at z=0, into the lot just
    // outside the main loop.
    position: [10, -1.2],
    heading: Math.PI / 4,
  },
];
