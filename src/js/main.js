import { Application } from "stimulus";
import GameController from "./game.js";

export const app = new Application();
app.register("game", GameController);
app.start();
