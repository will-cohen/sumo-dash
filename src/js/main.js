import { Application } from "stimulus";
import GameController from "./game.js";

const app = new Application();
app.register("game", GameController);
app.start();

console.log("Sumo Dash initialized");
