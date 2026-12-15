import { ChatStory } from "./ChatStory";
import { ExplainerReel } from "./ExplainerReel";
import { GlitchNews } from "./GlitchNews";
import { SiteTour } from "./SiteTour";
import { Duo } from "./Duo";

export const RemotionRoot: React.FC = () => (
  <>
    <ExplainerReel />
    <ChatStory />
    <GlitchNews />
    <SiteTour />
    <Duo />
  </>
);
