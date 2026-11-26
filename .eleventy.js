export default function (eleventyConfig) {
  // Pass through JS and assets (CSS is compiled by Tailwind straight to dist/)
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/assets");

  return {
    dir: {
      input: "src",
      output: "dist",
    },
    templateFormats: ["html", "njk"],
  };
}



