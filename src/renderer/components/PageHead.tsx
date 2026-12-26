import './styles/PageHead.css';

/** the top of a page about one thing: its picture and its name, over its scene */
const PageHead: React.FC<{
  picture: React.ReactNode;
  children: React.ReactNode;
}> = ({ picture, children }) => (
  <div className="page-head">
    {picture}
    <div className="about">{children}</div>
  </div>
);

export default PageHead;
