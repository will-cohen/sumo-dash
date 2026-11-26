module.exports = function (eleventyConfig) {
  // Pass through JS, CSS, and assets
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/styles/main.css");

  return {
    dir: {
      input: "src",
      output: "dist",
    },
    templateFormats: ["html", "njk"],
  };
};
