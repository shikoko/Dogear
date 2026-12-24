import { ThenDots } from "./dots";
import "./styles/menu-path.css";

/** The way through a menu. The last part is what to choose. */
export const MenuPath = ({ menu }: { menu: string[] }) => (
  <ol className="menu-path" aria-label="In the menu">
    {menu.map((name, index) => (
      <li key={index} title={name}>
        <b>
          <span>{name}</span>
        </b>
        {index < menu.length - 1 && <ThenDots />}
      </li>
    ))}
  </ol>
);
