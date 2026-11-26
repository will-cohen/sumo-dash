export default function (eleventyConfig) {
  // Pass through JS (bundled output), CSS, and assets
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/styles");
  eleventyConfig.addPassthroughCopy("src/assets");

  return {
    dir: {
      input: "src",
      output: "dist",
    },
    templateFormats: ["html", "njk"],
  };
}



