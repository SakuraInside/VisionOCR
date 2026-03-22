cmake_minimum_required(VERSION 3.14)
project(VisionOCRGateway CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)
FetchContent_Declare(
  httplib
  GIT_REPOSITORY https://github.com/yhirose/cpp-httplib.git
  GIT_TAG v0.14.3
)
FetchContent_MakeAvailable(httplib)

add_executable(VisionOCRGateway gateway.cpp)
target_link_libraries(VisionOCRGateway PRIVATE httplib::httplib)

if(MSVC)
  target_compile_definitions(VisionOCRGateway PRIVATE _CRT_SECURE_NO_WARNINGS)
endif()
