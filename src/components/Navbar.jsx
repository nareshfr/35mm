import SegmentedTabs from "./SegmentedTabs";

const categories = ["All", "Movies", "Shows", "Books", "Manga"];

export default function Navbar({ active, onChange, className = "" }) {
  return (
    <SegmentedTabs
      options={categories}
      value={active}
      onChange={onChange}
      size="md"
      ariaLabel="Filter library by media type"
      className={className}
    />
  );
}
