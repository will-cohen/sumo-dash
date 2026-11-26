module.exports = function (eleventyConfig) {
  // Pass through CSS and JS files without processing
  eleventyConfig.addPassthroughCopy("src/styles");
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/assets");

  // Minify CSS in production
  if (process.env.NODE_ENV === "production") {
    eleventyConfig.addNunjucksFilter("cssmin", (code) => {
      return code.replace(/\s+/g, " ").trim();
    });
  }

  return {
    dir: {
      input: "src",
      output: "dist",
    },
    templateFormats: ["html", "njk"],
  };
};
