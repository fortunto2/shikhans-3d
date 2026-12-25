// One level of a layer from the level above it.
@group(0) @binding(0) var from_: texture_2d<f32>;
@group(0) @binding(1) var into: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn half(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(into))) { return; }
  let p = vec2i(id.xy) * 2; let top = vec2i(textureDimensions(from_)) - 1;
  textureStore(into, id.xy, (textureLoad(from_, p, 0) + textureLoad(from_, min(p + vec2i(1, 0), top), 0) + textureLoad(from_, min(p + vec2i(0, 1), top), 0) + textureLoad(from_, min(p + vec2i(1, 1), top), 0)) / 4.0);
}
